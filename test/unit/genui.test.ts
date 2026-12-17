// Unit tests of generative UI (ADR 0033): the catalog's schemas and caps (shared/genui.ts checkUi: clean copies, one
// clear error a model can act on, links limited to http(s) and local absolute paths), the ```sb-ui fences of question
// previews (splitUiFences), and the store behind show_ui (main/genui/artifacts.ts): where a visual goes (chat, its
// Orchestrator, its next question with the 60 s fallback), replace by id, at most 20 per chat, persistence across a restart,
// merge into the chat's items by time, removal with the chat.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatItem, ChatSummary, PendingRequest } from '../../src/shared/contract';
import { ARTIFACT_MAX_BYTES, ARTIFACT_MAX_PER_CHAT, BRIEF_EXAMPLE, UI_STATUSES, checkUi, describeUi, hasUiFence, safeHref, splitUiFences, textOfUi } from '../../src/shared/genui';
import { Artifacts, showUiTool, type Artifact } from '../../src/main/genui/artifacts';
import { compactMcpTool } from '../../src/main/chats/tool-visibility';
import { SCREENSHOT_HINT } from '../../src/main/ask-image';
import type { CallCtx } from '../../src/main/mcp/server';
import { BRIEF_REFUSAL } from '../../src/shared/yes-no';
import { ToolRefusal } from '../../src/main/mcp/refusal';

const table = { columns: ['Test', 'Esito'], rows: [{ cells: ['TC 1', 'ok'], status: 'ok', link: { label: 'evidenza', href: 'C:\\qa\\tc1.png' } }, { cells: ['TC 2'] }] };

describe('checkUi: the catalog schemas', () => {
  it('accepts each component and returns a clean copy without unknown keys', () => {
    const r = checkUi('table', { ...table, extra: 1, rows: [{ ...table.rows[0], onclick: 'x' }] });
    expect(r).toEqual({ ok: true, spec: { component: 'table', props: { columns: ['Test', 'Esito'], rows: [{ cells: ['TC 1', 'ok'], status: 'ok', link: { label: 'evidenza', href: 'C:\\qa\\tc1.png' } }] } } });
    expect(checkUi('cards', { options: [{ title: 'A', pros: ['veloce'], cons: ['fragile'], effort: '1 h', risk: 'low', recommended: true }, { title: 'B' }] }).ok).toBe(true);
    expect(checkUi('board', { lanes: [{ title: 'Falliti', status: 'fail', items: [{ title: 'TC 7', detail: 'anche su master', links: [{ label: 'bug', href: 'https://tracker.example.com/bug/1' }] }] }, { title: 'Vuota', items: [] }] }).ok).toBe(true);
    expect(checkUi('diffList', { groups: [{ area: 'main', files: [{ path: 'src/main/x.ts', why: 'nuovo tool', added: 10, removed: 0 }] }] }).ok).toBe(true);
    expect(checkUi('barChart', { unit: '$', bars: [{ label: 'QA', value: 1.84 }, { label: 'Fix', value: -0.2, note: 'rimborso' }] }).ok).toBe(true);
  });

  it('names the path and what is expected on a wrong call', () => {
    expect(checkUi('pie', {})).toMatchObject({ ok: false, error: expect.stringContaining('expected one of table, cards, board, diffList, barChart, brief') });
    expect(checkUi('table', { columns: ['a'] })).toEqual({ ok: false, error: 'table props.rows: missing' });
    expect(checkUi('table', { columns: ['a'], rows: [{ cells: ['x', 'y'] }] })).toEqual({ ok: false, error: 'table props.rows[0].cells: 2 cells for 1 columns' });
    expect(checkUi('table', { columns: ['a'], rows: [{ cells: ['x'], status: 'green' }] })).toMatchObject({ ok: false, error: expect.stringContaining('props.rows[0].status: expected one of ok, fail') });
    expect(checkUi('barChart', { bars: [{ label: 'x', value: '3' }] })).toEqual({ ok: false, error: 'barChart props.bars[0].value: expected a number, got string' });
    expect(checkUi('cards', { options: [] })).toEqual({ ok: false, error: 'cards props.options: needs at least 1 item' });
    expect(checkUi('cards', { options: [{ title: 'a', recommended: true }, { title: 'b', recommended: true }] })).toEqual({ ok: false, error: 'cards props.options: at most one option may be recommended' });
    expect(checkUi('board', { lanes: [{ title: '  ', items: [] }] })).toEqual({ ok: false, error: 'board props.lanes[0].title: empty string' });
  });

  it('caps sizes: rows, text length, the whole props', () => {
    expect(checkUi('table', { columns: ['a'], rows: Array.from({ length: 201 }, () => ({ cells: ['x'] })) })).toMatchObject({ ok: false, error: expect.stringContaining('too many items (201, max 200)') });
    expect(checkUi('table', { columns: ['a'], rows: [{ cells: ['x'.repeat(301)] }] })).toMatchObject({ ok: false, error: expect.stringContaining('too long (301 chars, max 300)') });
    const big = { columns: ['a'], rows: Array.from({ length: 150 }, () => ({ cells: ['y'.repeat(250)] })) };
    expect(JSON.stringify(big).length).toBeGreaterThan(ARTIFACT_MAX_BYTES);
    expect(checkUi('table', big)).toMatchObject({ ok: false, error: expect.stringContaining('props: too big') });
  });

  it('links: only http(s) URLs and local absolute paths', () => {
    expect(safeHref('https://tracker.example.com/bug/1')).toBe('web');
    expect(safeHref('C:\\report\\qa.md')).toBe('file');
    expect(safeHref('file:///C:/report/qa.md')).toBe('file');
    expect(safeHref('/home/user/report/qa.md')).toBe('file'); // macOS / Linux (ADR 0054)
    expect(safeHref('file:///Users/me/report/qa.md')).toBe('file');
    for (const bad of ['//host/share/x', '/\\host\\x', 'file:////host/x']) expect(safeHref(bad)).toBeNull();
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '\\\\host\\share\\x', 'relative/x.md', 'file://host/share/x']) expect(safeHref(bad)).toBeNull();
    expect(checkUi('table', { columns: ['a'], rows: [{ cells: ['x'], link: { label: 'l', href: 'javascript:alert(1)' } }] })).toMatchObject({ ok: false, error: expect.stringContaining('expected an http(s) URL or an absolute local path') });
  });

  it('describeUi: a one-line text of each view', () => {
    const r = checkUi('barChart', { unit: '$', bars: [{ label: 'QA', value: 2 }] });
    expect(r.ok && describeUi(r.spec)).toBe('Grafico: QA 2$');
  });
});

describe('textOfUi: a visual as text for Copia', () => {
  const spec = (component: string, props: unknown) => { const r = checkUi(component, props); if (!r.ok) throw new Error(r.error); return r.spec; };
  it('a table becomes a markdown table with its status, empty cells and an escaped pipe', () => {
    const t = textOfUi(spec('table', { columns: ['Caso', 'Nota'], rows: [{ cells: ['TC 1', 'a | b'], status: 'ok' }, { cells: ['TC 2', ''], status: 'fail' }] }), 'QA');
    expect(t).toBe('**QA**\n\n| Stato | Caso | Nota |\n| --- | --- | --- |\n| OK | TC 1 | a \\| b |\n| Fallito | TC 2 |  |');
  });
  it('a diffList lists its paths as code, a chart its values with the unit, cards the recommended one', () => {
    expect(textOfUi(spec('diffList', { groups: [{ area: 'Calcolo', files: [{ path: 'src/a.ts', added: 2, removed: 1, why: 'fix' }] }] }))).toBe('**Calcolo**\n- `src/a.ts` +2 −1: fix');
    expect(textOfUi(spec('barChart', { unit: '$', bars: [{ label: 'Orchestrator', value: 4.12 }] }))).toBe('- Orchestrator: 4.12 $');
    expect(textOfUi(spec('cards', { options: [{ title: 'A', recommended: true, pros: ['piccolo'], risk: 'low' }] }))).toBe('- **A** (consigliata)\n  - + piccolo\n  - rischio basso');
  });
});

describe('splitUiFences: sb-ui fences in a question preview', () => {
  it('splits markdown and visuals, keeping their order', () => {
    const md = 'Prima:\n\n```sb-ui\n{"component":"table","title":"Esiti","props":{"columns":["a"],"rows":[{"cells":["1"]}]}}\n```\n\nPoi testo.';
    expect(hasUiFence(md)).toBe(true);
    const parts = splitUiFences(md);
    expect(parts.map(p => p.kind)).toEqual(['md', 'ui', 'md']);
    expect(parts[1]).toMatchObject({ kind: 'ui', title: 'Esiti', spec: { component: 'table' } });
  });

  it('a wrong fence stays visible with its error; other fences are plain markdown', () => {
    const parts = splitUiFences('~~~sb-ui\n{nope\n~~~\n```sb-ui\n{"component":"cards","props":{"options":[]}}\n```\n```json\n{"a":1}\n```');
    expect(parts[0]).toMatchObject({ kind: 'bad', error: expect.stringContaining('JSON non valido') });
    expect(parts[1]).toMatchObject({ kind: 'bad', error: expect.stringContaining('needs at least 1 item') });
    expect(parts[2]?.kind === 'md' && parts[2].text.trim()).toBe('```json\n{"a":1}\n```');
    expect(hasUiFence('```json\n{}\n```')).toBe(false);
  });
});

const chat = (id: string, p: Partial<ChatSummary> = {}): ChatSummary => ({
  id, harness: 'claude', origin: 'app', title: `Chat ${id}`, cwd: 'C:\\x', sessionId: null, model: null, effort: null, permissionMode: null,
  state: 'running', costUsd: 0, pending: 0, isOrchestrator: false, lastText: '', updatedAt: 0, browserTabIds: [], ...p,
});

function setup(chats: ChatSummary[], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-genui-'))) {
  const sent: { chatId: string; item: ChatItem }[] = [];
  let t = 1_000;
  const store = new Artifacts({ dir, chats: () => chats, emit: (chatId, item) => sent.push({ chatId, item }), now: () => t++, askWaitMs: 60_000 });
  return { store, sent, dir };
}
const args = (p: Record<string, unknown> = {}) => ({ title: 'Esiti QA', summary: '1 passato su 2', component: 'table', props: table, ...p });
const question = (chatId: string, id = 'q1'): PendingRequest => ({ id, chatId, type: 'question', tool: 'AskUserQuestion', title: 'Che faccio?', detail: '', input: {}, at: 0 });

const brief = { done: ['Ho corretto il bottone', 'Test verdi'], ifYes: 'Faccio il merge', ifNo: 'Resta sul branch', checks: [{ label: '42/42 test', status: 'ok' }], images: [{ path: 'C:\\qa\\dopo.png', caption: 'Dopo' }], files: [{ path: 'src/a.ts', why: 'il fix', added: 3, removed: 1 }] };

describe('brief: a question\'s context (ADR 0150)', () => {
  it('checks the brief and says it as text', () => {
    const r = checkUi('brief', brief);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(describeUi(r.spec)).toBe('Fatto: Ho corretto il bottone · Test verdi');
    const text = textOfUi(r.spec, 'Riepilogo');
    expect(text).toContain('- Ho corretto il bottone');
    expect(text).toContain('[OK] 42/42 test');
    expect(text).toContain('**Se Sì:** Faccio il merge');
    // ADR 0327: a question needs what each choice does; «Cosa ho fatto» only when there is something to tell
    const bare = checkUi('brief', { ifYes: 'Faccio il merge', ifNo: 'Resta sul branch', why: 'Così la correzione arriva a tutti' });
    expect(bare.ok && bare.spec.component === 'brief' && bare.spec.props.done).toEqual([]);
    if (bare.ok) expect(describeUi(bare.spec)).toBe('Se Sì: Faccio il merge · Se No: Resta sul branch');
    expect(checkUi('brief', { done: ['x'], ifYes: 'a' })).toEqual({ ok: false, error: 'brief props.ifNo: missing' });
    expect(checkUi('brief', { done: ['x'], ifNo: 'b' })).toEqual({ ok: false, error: 'brief props.ifYes: missing' });
    expect(checkUi('brief', { ...brief, files: [{ path: 'a', href: 'javascript:alert(1)' }] }).ok).toBe(false);
  });

  it('supports multi-option briefs and context-only briefs without ifYes/ifNo, and rejects invalid mixes or empty briefs', () => {
    const multi = checkUi('brief', {
      why: 'Scegli dove pubblicare.',
      done: ['Build completata'],
      options: [
        { label: 'Staging', detail: 'Ambiente di test condiviso', recommended: true },
        { label: 'Locale', detail: 'Solo sulla tua macchina' },
      ],
    });
    expect(multi.ok).toBe(true);
    if (multi.ok) {
      expect(describeUi({ component: 'brief', props: { ...multi.spec.props, done: [] } } as never)).toBe('Opzioni: Staging · Locale');
      const md = textOfUi(multi.spec, 'Scelta');
      expect(md).toContain('**Opzioni**');
      expect(md).toContain('- **Staging** (consigliata): Ambiente di test condiviso');
      expect(md).not.toContain('Se Sì');
      expect(md).not.toContain('Se No');
      expect(md).not.toContain('undefined');
    }

    // context-only brief (why / done / evidence) without ifYes/ifNo
    const ctxOnly = checkUi('brief', { why: 'Contesto per la scelta.', checks: [{ label: 'Test', status: 'ok' }] });
    expect(ctxOnly.ok).toBe(true);
    if (ctxOnly.ok) {
      expect(describeUi(ctxOnly.spec)).toBe('Contesto per la scelta.');
      const md = textOfUi(ctxOnly.spec);
      expect(md).toContain('Contesto per la scelta.');
      expect(md).not.toContain('Se Sì');
      expect(md).not.toContain('undefined');
    }

    // validation errors
    expect(checkUi('brief', {}).ok).toBe(false);
    expect(checkUi('brief', { done: [] }).ok).toBe(false);
    expect(checkUi('brief', { options: [{ label: 'Solo una', detail: 'dettaglio' }] }).ok).toBe(false);
    expect(checkUi('brief', {
      options: [
        { label: 'A', detail: 'd1', recommended: true },
        { label: 'B', detail: 'd2', recommended: true },
      ],
    })).toEqual({ ok: false, error: 'brief props.options: at most one option may be recommended' });
    expect(checkUi('brief', {
      options: [
        { label: 'A', detail: 'd1' },
        { label: 'B', detail: 'd2' },
      ],
      ifYes: 'y',
      ifNo: 'n',
    })).toEqual({ ok: false, error: 'brief props.options: cannot be combined with ifYes or ifNo' });
  });
});

describe('Artifacts: the store behind show_ui', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('a brief goes only on the next question, and the gates see it waiting (ADR 0150)', () => {
    const { store } = setup([chat('w')]);
    expect(() => store.show('w', args({ component: 'brief', props: brief }))).toThrow('brief: only with target "next-ask"');
    expect(store.hasBrief('w')).toBe(false);
    store.show('w', args({ id: 'tbl', target: 'next-ask' }));
    expect(store.hasBrief('w')).toBe(false);                         // another visual is not a brief
    store.show('w', args({ id: 'b', component: 'brief', props: brief, target: 'next-ask' }));
    expect(store.hasBrief('w')).toBe(true);
    store.observe('pending:added', question('w', 'q1'));
    expect(store.hasBrief('w')).toBe(false);                         // used by that question: the next one needs its own
    expect(store.items('w').find(i => i.key === 'b')).toMatchObject({ askId: 'q1' });
    store.stop();
  });

  it('a brief can map the engine\'s own option labels to Sì / No for its question (#378)', () => {
    const { store } = setup([chat('w')]);
    store.show('w', args({ id: 'b', component: 'brief', props: brief, target: 'next-ask' }));
    expect(store.briefOptions('w')).toBeNull();
    store.show('w', args({ id: 'b', component: 'brief', props: { ...brief, yesOption: 'Approve Plan', noOption: 'Request Changes' }, target: 'next-ask' }));
    expect(store.briefOptions('w')).toEqual({ yes: 'Approve Plan', no: 'Request Changes' });
    store.observe('pending:added', question('w', 'q1'));
    expect(store.briefOptions('w')).toBeNull(); // used by that question
    store.stop();
  });

  it('a brief screenshot the card could not show is sent back at once, naming the evidence folder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-genui-'));
    const store = new Artifacts({ dir, chats: () => [chat('w')], emit: () => {}, askWaitMs: 60_000, evidenceDir: 'C:\\sb\\evidence',
      imageProblem: p => (p.startsWith('C:\\qa') ? 'Fuori dalle cartelle ammesse.' : null) });
    expect(() => store.show('w', args({ component: 'brief', props: brief, target: 'next-ask' }))).toThrow(/images\[0\] \(C:\\qa\\dopo\.png\): Fuori dalle cartelle ammesse\..*under C:\\sb\\evidence/);
    expect(store.hasBrief('w')).toBe(false);
    store.show('w', args({ component: 'brief', props: { ...brief, images: [{ path: 'C:\\sb\\evidence\\dopo.png' }] }, target: 'next-ask' }));
    expect(store.hasBrief('w')).toBe(true);
    store.stop();
  });

  it('briefVisuals validates only the displayed 8-image slice (brief first, case/slash dedup)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-genui-inline-'));
    const validImg = path.join(dir, 'after.png');
    const validBriefImg = path.join(dir, 'brief.png');
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    fs.writeFileSync(validImg, pngBytes);
    fs.writeFileSync(validBriefImg, pngBytes);
    const store = new Artifacts({
      dir,
      chats: () => [chat('w')],
      emit: () => {},
      askWaitMs: 60_000,
      imageProblem: p => (p === validImg || p === validBriefImg ? null : 'L\'immagine non c\'è'),
    });
    expect(store.briefVisuals('w', [])).toBe(false);
    expect(store.briefVisuals('w', [path.join(dir, 'missing.png')])).toBe(false);
    expect(store.briefVisuals('w', [path.join(dir, 'missing.png'), validImg])).toBe(true);

    // (a) 8 missing distinct inline paths + 9th valid PNG: gate validates ONLY the 8 displayed slots -> refused
    const missing8 = Array.from({ length: 8 }, (_, i) => path.join(dir, `missing-${i + 1}.png`));
    expect(store.briefVisuals('w', [...missing8, validImg])).toBe(false);

    // Slash/case duplicates do not burn slots: same first path written with / and \ still leaves slot 8 for validImg
    const m0Forward = missing8[0]!.replace(/\\/g, '/');
    expect(store.briefVisuals('w', [missing8[0]!, m0Forward, ...missing8.slice(1, 7), validImg])).toBe(true);

    // (b) Waiting brief with valid image + 8 missing inline refs -> brief comes first, slot 0 is valid -> accepted
    store.show('w', {
      title: 'Check shot',
      summary: 'Summary',
      component: 'brief',
      target: 'next-ask',
      props: { done: ['Checked'], ifYes: 'Proceed', ifNo: 'Stop', images: [{ path: validBriefImg, caption: 'After' }] },
    });
    expect(store.briefVisuals('w', missing8)).toBe(true);
    store.stop();
  });

  it('target chat: an item of the calling chat, emitted and saved; a wrong call throws a clear error', () => {
    const { store, sent, dir } = setup([chat('w')]);
    expect(store.show('w', args({ id: 'qa' }))).toContain('Mostrato in questa chat: table "Esiti QA" (id qa');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ chatId: 'w', item: { kind: 'artifact', id: 'art-qa', key: 'qa', target: 'chat', ui: { component: 'table' } } });
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'w.json'), 'utf8'))).toHaveLength(1);
    expect(() => store.show('w', args({ summary: '' }))).toThrow('summary: required');
    // the chat's own mistake: a refusal (info in the log), never a failed tool Manutenzione files as an app bug (#438)
    expect(() => store.show('w', args({ title: undefined, summary: undefined }))).toThrow(ToolRefusal);
    expect(() => store.show('w', args({ props: { columns: [] } }))).toThrow(/table props.columns: needs at least 1 item; props.rows: missing\. Fix all fields/);
    expect(() => store.show('w', args({ target: 'popup' }))).toThrow('target: expected one of chat, orchestrator, next-ask');
    expect(() => store.show('w', args({ id: 'a b' }))).toThrow('id: 1-40');
    expect(() => store.show('gone', args())).toThrow('no longer in the app');
  });

  it('the same id replaces the visual; at most 20 per chat, the oldest go', () => {
    const { store } = setup([chat('w')]);
    store.show('w', args({ id: 'b' }));
    const at = store.items('w')[0]!.at;
    store.show('w', args({ id: 'b', title: 'Aggiornata' }));
    expect(store.items('w').map(a => [a.title, a.at])).toEqual([['Aggiornata', at]]); // keeps its time: same place after a reload
    for (let i = 0; i < ARTIFACT_MAX_PER_CHAT + 3; i++) store.show('w', args({ id: `n${i}` }));
    const ids = store.items('w').map(a => a.key);
    expect(ids).toHaveLength(ARTIFACT_MAX_PER_CHAT);
    expect(ids[0]).toBe('n3');
  });

  it('target orchestrator: shown in the Orchestrator, with the sender', () => {
    const all = [chat('r1', { isOrchestrator: true, title: 'Orchestrator' }), chat('w', { title: 'QA · Rimborsi' }), chat('aw', { cwd: 'C:/repo' })];
    const { store, sent } = setup(all);
    expect(store.show('w', args({ target: 'orchestrator' }))).toContain('nell’Orchestrator');
    expect(sent.at(-1)).toMatchObject({ chatId: 'r1', item: { from: 'QA · Rimborsi', target: 'orchestrator' } });
    store.show('aw', args({ target: 'orchestrator' }));
    expect(sent.at(-1)?.chatId).toBe('r1');
    // two chats with the same id never replace each other in the Orchestrator; the sender's folder goes along
    const w2 = chat('w2', { cwd: 'C:\\repo2' });
    all.push(w2);
    store.show('w', args({ id: 'status', target: 'orchestrator' }));
    store.show('w2', args({ id: 'status', target: 'orchestrator' }));
    expect(store.items('r1').filter(a => a.key === 'status').map(a => [a.id, a.cwd])).toEqual([['art-w-status', 'C:\\x'], ['art-w2-status', 'C:\\repo2']]);
    store.show('r1', args({ target: 'orchestrator' }));
    expect(sent.at(-1)).toMatchObject({ chatId: 'r1' });
    expect((sent.at(-1)?.item as Artifact).from).toBeUndefined();
  });

  it('target next-ask: waits, then attaches to the chat\'s next question; with none in 60 s it becomes a card', () => {
    vi.useFakeTimers();
    const { store, sent } = setup([chat('w'), chat('o')]);
    store.show('w', args({ id: 'a', target: 'next-ask' }));
    expect(store.items('w')[0]).toMatchObject({ waiting: true });
    store.observe('pending:added', question('o'));                     // another chat's question: not this one
    store.observe('pending:added', { ...question('w'), type: 'permission' });
    expect(store.items('w')[0]?.waiting).toBe(true);
    store.observe('pending:added', question('w', 'q7'));
    expect(store.items('w')[0]).toMatchObject({ askId: 'q7' });
    expect(store.items('w')[0]?.waiting).toBeUndefined();
    vi.advanceTimersByTime(61_000);                                   // linked: the fallback timer is gone
    expect(store.items('w')[0]?.askId).toBe('q7');

    store.show('w', args({ id: 'b', target: 'next-ask' }));
    const n = sent.length;
    vi.advanceTimersByTime(59_000);
    expect(store.items('w').find(a => a.key === 'b')?.waiting).toBe(true);
    vi.advanceTimersByTime(2_000);
    const b = store.items('w').find(a => a.key === 'b')!;
    expect(b.waiting).toBeUndefined();
    expect(b.askId).toBeUndefined();
    expect(sent.length).toBe(n + 1);                                   // the page hears it once more
    store.stop();
  });

  it('hold/releaseHeld reserves waiting next-ask briefs per requestId without cross-question leaks', () => {
    vi.useFakeTimers();
    const { store, sent } = setup([chat('w')]);

    // Brief A -> hold reqA -> Brief B -> hold reqB -> Brief C (unreserved)
    store.show('w', args({ id: 'brief-a', component: 'brief', props: brief, target: 'next-ask' }));
    store.hold('w', 'reqA');
    // Reserved brief for reqA does not satisfy unreserved brief checks for a subsequent question
    expect(store.hasBrief('w')).toBe(false);

    store.show('w', args({ id: 'brief-b', component: 'brief', props: brief, target: 'next-ask' }));
    expect(store.hasBrief('w')).toBe(true);
    store.hold('w', 'reqB');

    vi.advanceTimersByTime(120_000);
    expect(store.items('w').find(a => a.key === 'brief-a')?.waiting).toBe(true);
    expect(store.items('w').find(a => a.key === 'brief-b')?.waiting).toBe(true);

    // Unreserved brief C -> non-ladder question reqC links ONLY brief-c, never brief-a or brief-b
    store.show('w', args({ id: 'brief-c', component: 'brief', props: brief, target: 'next-ask' }));
    store.observe('pending:added', question('w', 'reqC'));
    expect(store.items('w').find(a => a.key === 'brief-c')?.askId).toBe('reqC');
    expect(store.items('w').find(a => a.key === 'brief-a')?.waiting).toBe(true);
    expect(store.items('w').find(a => a.key === 'brief-b')?.waiting).toBe(true);

    // Revealing reqA links ONLY brief-a, leaving brief-b waiting for reqB
    store.observe('pending:added', question('w', 'reqA'));
    store.releaseHeld('w', 'reqA');
    expect(store.items('w').find(a => a.key === 'brief-a')).toMatchObject({ askId: 'reqA' });
    expect(store.items('w').find(a => a.key === 'brief-a')?.waiting).toBeUndefined();
    expect(store.items('w').find(a => a.key === 'brief-b')?.waiting).toBe(true);

    // Agent settles reqB without reaching user: releasing reqB settles ONLY brief-b to a plain card
    const beforeRelease = sent.length;
    store.releaseHeld('w', 'reqB');
    const settledB = store.items('w').find(a => a.key === 'brief-b')!;
    expect(settledB.waiting).toBeUndefined();
    expect(settledB.askId).toBeUndefined();
    expect(sent.length).toBe(beforeRelease + 1);
    store.stop();
  });

  it('survives a restart (a still-waiting one shows as a card) and merges into the items by time', () => {
    vi.useFakeTimers();
    const first = setup([chat('w')]);
    first.store.show('w', args({ id: 'x' }));
    first.store.show('w', args({ id: 'y', target: 'next-ask' }));
    first.store.stop();
    const again = setup([chat('w')], first.dir);
    const items = again.store.items('w');
    expect(items.map(a => a.key)).toEqual(['x', 'y']);
    expect(items[1]?.waiting).toBeUndefined();
    const base: ChatItem[] = [
      { kind: 'user', id: 'u', at: 500, text: 'via' },
      { kind: 'assistant', id: 'a1', at: 1_000, text: 'ecco' },
      { kind: 'assistant', id: 'a2', at: 5_000, text: 'dopo' },
    ];
    expect(again.store.merge('w', base).map(i => i.id)).toEqual(['u', 'a1', 'art-x', 'art-y', 'a2']);
    expect(again.store.merge('none', base)).toBe(base);
  });

  it('empty held reservation prevents a brief-less held question A from stealing a later unreserved brief B', () => {
    vi.useFakeTimers();
    const { store } = setup([chat('w')]);

    // reqA is held while NO brief is waiting yet; then briefB arrives unreserved
    store.hold('w', 'reqA');
    store.show('w', args({ id: 'brief-b', component: 'brief', props: brief, target: 'next-ask' }));

    // Revealing reqA must NOT steal briefB
    store.observe('pending:added', question('w', 'reqA'));
    expect(store.items('w').find(a => a.key === 'brief-b')?.waiting).toBe(true);
    expect(store.items('w').find(a => a.key === 'brief-b')?.askId).toBeUndefined();

    // Unreserved reqB links briefB
    store.observe('pending:added', question('w', 'reqB'));
    expect(store.items('w').find(a => a.key === 'brief-b')?.askId).toBe('reqB');
    expect(store.items('w').find(a => a.key === 'brief-b')?.waiting).toBeUndefined();
    store.stop();
  });

  it('a removed chat\'s visuals go, file included', () => {
    const { store, dir } = setup([chat('w')]);
    store.show('w', args());
    store.observe('chat:removed', { chatId: 'w' });
    expect(fs.existsSync(path.join(dir, 'w.json'))).toBe(false);
    expect(store.items('w')).toEqual([]);
  });

  it('a damaged or tampered file is ignored item by item (every visual re-checked on load)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-genui-'));
    fs.writeFileSync(path.join(dir, 'w.json'), JSON.stringify([
      { kind: 'artifact', id: 'art-ok', key: 'ok', at: 1, title: 't', summary: 's', target: 'chat', ui: { component: 'barChart', props: { bars: [{ label: 'a', value: 1 }] } } },
      { kind: 'artifact', id: 'art-bad', key: 'bad', at: 2, title: 't', summary: 's', target: 'chat', ui: { component: 'html', props: '<script>' } },
    ]));
    expect(setup([chat('w')], dir).store.items('w').map(a => a.key)).toEqual(['ok']);
    fs.writeFileSync(path.join(dir, 'w.json'), '{not json');
    expect(setup([chat('w')], dir).store.items('w')).toEqual([]);
  });

  it('show_ui: the tool knows its caller from the endpoint path', async () => {
    const { store, sent } = setup([chat('w')]);
    const tool = showUiTool(store);
    expect(tool.inputSchema).toMatchObject({ required: ['title', 'summary', 'component'] });
    const ctx = { mount: 'browser-chat', params: { chatId: 'w', token: 't' }, sessionId: '', signal: new AbortController().signal, progress: () => false } satisfies CallCtx;
    await expect(Promise.resolve(tool.run(args(), ctx))).resolves.toContain('Mostrato in questa chat');
    expect(sent[0]?.chatId).toBe('w');
    await expect(Promise.resolve(tool.run({ title: 'Flat', summary: 'Via propsJson', component: 'brief', target: 'next-ask', propsJson: JSON.stringify({ done: ['Verified'], ifYes: 'Go', ifNo: 'Stop' }) }, ctx))).resolves.toContain('Mostrato sulla tua prossima domanda (ask_user o AskUserQuestion)');
    const compact = compactMcpTool(tool);
    expect(compact.description.length).toBeLessThanOrEqual(140);
    expect(compact.description).toContain('ask_user');
    expect(compact.description).toContain('propsJson');
  });

  it('show_ui says how to attach a screenshot: a local path, never a remote URL (issue #83)', () => {
    const tool = showUiTool(setup([chat('w')]).store);
    // once per chat: in the endpoint's instructions, not again in this tool's description
    expect(tool.description).not.toContain(SCREENSHOT_HINT);
    expect(SCREENSHOT_HINT).toMatch(/absolute path/);expect(SCREENSHOT_HINT).toMatch(/AskUserQuestion/);expect(SCREENSHOT_HINT).toMatch(/data: PNG/);expect(SCREENSHOT_HINT).toMatch(/Never an http URL/);
  });
});
it('normalizes a brief done string without relaxing its text limit', () => {
  expect(checkUi('brief', { done: '  Verified the fix  ', ifYes: 'Proceed', ifNo: 'Wait' })).toEqual({ ok: true, spec: { component: 'brief', props: { done: ['Verified the fix'], ifYes: 'Proceed', ifNo: 'Wait' } } });
  expect(checkUi('brief', { done: 'x'.repeat(201), ifYes: 'Proceed', ifNo: 'Wait' }).ok).toBe(false);
});
it('reports all brief call shape problems together, without persisting an artifact', () => {
  const { store } = setup([chat('w')]);
  let message = '';
  try { store.show('w', { component: 'brief', target: 'next-ask', props: { done: ['ok'], ifYes: 'x'.repeat(201), checks: [{ label: '', status: 'invalid' }] } }); } catch (e) { message = String(e); }
  for (const name of ['title', 'summary', 'props.ifYes', 'props.ifNo', 'props.checks[0].label', 'props.checks[0].status']) expect(message).toContain(name);
  expect(message).toContain('Minimal brief example:');
  expect(store.items('w')).toEqual([]);
});
it('documents a complete brief example that show_ui accepts', () => {
  const { store } = setup([chat('w')]); const description = showUiTool(store).description;
  const example = description.match(/Brief example: (\{[^\n]+\})/)?.[1]; expect(example).toBeTruthy();
  expect(() => store.show('w', JSON.parse(example!))).not.toThrow();
  expect(showUiTool(store).inputSchema).toMatchObject({ properties: { props: { properties: {
    done: { type: 'array', minItems: 1, maxItems: 5, items: { maxLength: 200 } }, ifYes: { maxLength: 200 }, ifNo: { maxLength: 200 },
  } } } });
});

describe('the first brief after a refused question passes (#440)', () => {
  it('the refusal of a question without a brief names title, summary and the statuses, and carries a call show_ui accepts as it is', () => {
    for (const word of ['title and summary are required', ...UI_STATUSES]) expect(BRIEF_REFUSAL).toContain(word);
    const call = BRIEF_REFUSAL.slice(BRIEF_REFUSAL.indexOf('{"title"'));
    expect(call).toBe(BRIEF_EXAMPLE);
    const { store } = setup([chat('w')]);
    expect(() => store.show('w', JSON.parse(call))).not.toThrow();
    expect(JSON.parse(call).props.checks).toMatchObject([{ status: 'ok' }]);
    // the ask_user gate's wording of it (chats/acp.ts) keeps the example
    expect(BRIEF_REFUSAL.replace('ask the same yes/no question again', 'call ask_user again')).toContain(BRIEF_EXAMPLE);
    // the ask_user gate swaps these words (chats/acp.ts): they must stay in the text
    expect(BRIEF_REFUSAL).toContain('ask the same yes/no question again');
  });
  it('a status written by habit is read as the status it means; an unknown one is still sent back with the list', () => {
    const b = (status: unknown) => checkUi('brief', { done: ['x'], ifYes: 'y', ifNo: 'n', checks: [{ label: 'Tests', status }] });
    for (const [said, means] of [['pass', 'ok'], ['Passed', 'ok'], [' SUCCESS ', 'ok'], ['done', 'ok'], ['completed', 'ok'], ['failed', 'fail'], ['failure', 'fail'], ['error', 'fail'], ['warning', 'warn'], ['pending', 'todo'], ['in_progress', 'running'], ['in progress', 'running'], ['In-Progress', 'running'], ['ok', 'ok'], [' OK ', 'ok']]) {
      expect(b(said)).toMatchObject({ ok: true, spec: { props: { checks: [{ status: means }] } } });
    }
    expect(checkUi('table', { columns: ['a'], rows: [{ cells: ['x'], status: 'pass' }] })).toMatchObject({ ok: true, spec: { props: { rows: [{ status: 'ok' }] } } });
    for (const bad of ['green', 'constructor', 'toString', 7, {}]) expect(b(bad)).toMatchObject({ ok: false, error: expect.stringContaining('props.checks[0].status: expected one of ok, fail, blocked, running, todo, info, warn') });
  });
});
