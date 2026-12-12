// #378: a worker tool that records approval only from its own picker labels («Approve Plan» / «Request Changes») can
// ask with them when the brief maps them (yesOption / noOption): the user answers a Sì / No card, the engine gets its
// label back. Real adapter gates with an intercepted wire, no process.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AcpSession } from '../../../src/main/chats/acp';
import { ClaudeSession } from '../../../src/main/chats/claude';
import { askImageRoots, readAskImage } from '../../../src/main/ask-image';
import { Artifacts } from '../../../src/main/genui/artifacts';
import { questionVisuals } from '../../../src/renderer/lib/question-visuals';
import { asYesNo, BRIEF_GRACE_MS, engineLabel, mappedYesNo } from '../../../src/shared/yes-no';
import { phoneQuestionReserved } from '../../../src/main/chats/phone-port';
import type { ChatItem, PendingRequest } from '../../../src/shared/contract';
import { recSink } from './helpers';

type Packet = Record<string, unknown>;
interface ClaudeWire { onControlRequest(packet: Packet): Promise<void>; write(packet: unknown): void; answer: ClaudeSession['answer'] }
interface AcpWire { onAgentRequest(id: string, method: string, packet: Packet): Promise<void>; write(packet: unknown): void; answer: AcpSession['answer'] }
const Q = 'Approvi il piano del modulo Ordini?';
const MAP = { yes: 'Approve Plan', no: 'Request Changes' };

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the option map', () => {
  it('matches only one short single-choice question with exactly the two declared labels', () => {
    const q = (labels: string[], extra = {}) => [{ question: Q, options: labels.map(label => ({ label })), ...extra }];
    expect(mappedYesNo(q(['Request Changes', 'Approve Plan']), MAP)).toEqual(MAP);
    expect(mappedYesNo(q(['Approve Plan', 'Reject']), MAP)).toBeNull();
    expect(mappedYesNo(q(['Approve Plan', 'Request Changes'], { multiSelect: true }), MAP)).toBeNull();
    expect(mappedYesNo(q(['Approve Plan', 'Request Changes']), null)).toBeNull();
    expect(mappedYesNo([...q(['Approve Plan', 'Request Changes']), ...q(['Approve Plan', 'Request Changes'])], MAP)).toBeNull();
    expect(mappedYesNo(q(['Approve Plan', 'Request Changes']), { yes: 'X', no: 'X' })).toBeNull();
    expect(asYesNo({ question: Q, options: [{ label: 'Request Changes', description: 'back to the plan' }, { label: 'Approve Plan' }] }, MAP).options)
      .toEqual([{ label: 'Sì' }, { label: 'No', description: 'back to the plan' }]);
    // the recommended mark: matched without it, carried to Sì / No, never sent to the engine
    expect(mappedYesNo(q(['Approve Plan (consigliato)', 'Request Changes']), MAP)).toEqual(MAP);
    expect(asYesNo({ question: Q, options: [{ label: 'Approve Plan (consigliato)' }, { label: 'Request Changes' }] }, MAP).options.map(o => o.label)).toEqual(['Sì (consigliato)', 'No']);
    expect([engineLabel('Sì (consigliato)', MAP), engineLabel('No', MAP), engineLabel('Prima cambia il titolo', MAP)]).toEqual(['Approve Plan', 'Request Changes', 'Prima cambia il titolo']);
  });
});

describe('the gates', () => {
  it('Claude: the card shows Sì / No, the AskUserQuestion answer carries the engine label', async () => {
    const sink = recSink();
    const wire = new ClaudeSession({ chatId: 'w', cwd: '.', yesNo: true, briefReady: () => true, briefOptions: async () => MAP }, sink) as unknown as ClaudeWire;
    const reply = vi.spyOn(wire, 'write').mockImplementation(() => {});
    await wire.onControlRequest({ request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't1',
      input: { questions: [{ question: Q, options: [{ label: 'Approve Plan' }, { label: 'Request Changes' }] }] } } });
    expect(reply).not.toHaveBeenCalled(); // not sent back as «not yes/no»
    expect(sink.pendings).toHaveLength(1);
    expect(sink.pendings[0]!.questions?.[0]?.options.map(o => o.label)).toEqual(['Sì', 'No']);
    expect(wire.answer('r1', { kind: 'question', answers: { [Q]: 'Sì' } })).toBe(true);
    const sent = JSON.stringify(reply.mock.calls.at(-1));
    expect(sent).toContain('"answers":{"Approvi il piano del modulo Ordini?":"Approve Plan"}');
  });

  it('Claude: without the map the same question is sent back, as before', async () => {
    const sink = recSink();
    const wire = new ClaudeSession({ chatId: 'w', cwd: '.', yesNo: true, briefReady: () => true, briefOptions: () => null }, sink) as unknown as ClaudeWire;
    const reply = vi.spyOn(wire, 'write').mockImplementation(() => {});
    await wire.onControlRequest({ request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't1',
      input: { questions: [{ question: Q, options: [{ label: 'Approve Plan' }, { label: 'Request Changes' }] }] } } });
    expect(sink.pendings).toHaveLength(0);
    expect(JSON.stringify(reply.mock.calls.at(-1))).toContain('yesOption');
  });

  it('#492 point 2: the refusal says first which rule this question broke (its options, its length), on both engines', async () => {
    const sink = recSink();
    const wire = new ClaudeSession({ chatId: 'w', cwd: '.', yesNo: true, briefReady: () => true, briefOptions: () => null }, sink) as unknown as ClaudeWire;
    const reply = vi.spyOn(wire, 'write').mockImplementation(() => {});
    await wire.onControlRequest({ request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't1',
      input: { questions: [{ question: Q, options: [{ label: 'Opzione A' }, { label: 'Opzione B' }, { label: 'Opzione C' }] }] } } });
    const said = JSON.stringify(reply.mock.calls.at(-1));
    expect(said).toMatch(/"message":"Its options are \\"Opzione A\\", \\"Opzione B\\", \\"Opzione C\\": mark exactly one/);
    const acpSink = recSink();
    const acp = new AcpSession({ chatId: 'w', cwd: '.', engineId: 'cursor', label: 'Cursor', args: ['acp'], yesNo: true, briefReady: () => true, briefOptions: () => null }, acpSink) as unknown as AcpWire;
    const acpReply = vi.spyOn(acp, 'write').mockImplementation(() => {});
    await acp.onAgentRequest('7', 'cursor/ask_question', { questions: [{ id: 'q', prompt: 'Pubblico la pagina? '.repeat(12), options: [{ id: 'y', label: 'Sì' }, { id: 'n', label: 'No' }] }] });
    expect(JSON.stringify(acpReply.mock.calls.at(-1))).toMatch(/"reason":"It has \d+ characters; the limit is 120/);
  });

  it('Cursor (ACP): the card shows Sì / No, the answer selects the engine option id', async () => {
    const sink = recSink();
    const wire = new AcpSession({ chatId: 'w', cwd: '.', engineId: 'cursor', label: 'Cursor', args: ['acp'], yesNo: true, briefReady: () => true, briefOptions: () => MAP }, sink) as unknown as AcpWire;
    const reply = vi.spyOn(wire, 'write').mockImplementation(() => {});
    await wire.onAgentRequest('7', 'cursor/ask_question', { questions: [{ id: 'q', prompt: Q, options: [{ id: 'approve', label: 'Approve Plan' }, { id: 'changes', label: 'Request Changes' }] }] });
    expect(sink.pendings).toHaveLength(1);
    const p = sink.pendings[0]!;
    expect(p.questions?.[0]?.options.map(o => o.label)).toEqual(['Sì', 'No']);
    wire.answer(p.id, { kind: 'question', answers: { [Q]: 'No' } });
    expect(JSON.stringify(reply.mock.calls.at(-1))).toContain('"selectedOptionIds":["changes"]');
  });

  it('Claude: a mapped question sent before its brief waits the same moment, then is shown mapped', async () => {
    vi.useFakeTimers();
    const sink = recSink();
    let brief: typeof MAP | null = null;
    const wire = new ClaudeSession({ chatId: 'w', cwd: '.', yesNo: true, briefReady: () => !!brief, briefOptions: () => brief }, sink) as unknown as ClaudeWire;
    const reply = vi.spyOn(wire, 'write').mockImplementation(() => {});
    await wire.onControlRequest({ request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't1',
      input: { questions: [{ question: Q, options: [{ label: 'Approve Plan' }, { label: 'Request Changes' }] }] } } });
    expect(reply).not.toHaveBeenCalled(); // not refused at once: its brief may be on its way
    brief = MAP; // the show_ui sent in parallel lands
    await vi.advanceTimersByTimeAsync(BRIEF_GRACE_MS);
    expect(reply).not.toHaveBeenCalled();
    expect(sink.pendings[0]?.questions?.[0]?.options.map(o => o.label)).toEqual(['Sì', 'No']);
  });
});

describe('reserved questions', () => {
  it('an engine label the brief maps counts for the reserved check (no phone button for «merge»)', () => {
    const p = { id: 'q1', chatId: 'w', type: 'question', tool: 'AskUserQuestion', title: Q, detail: Q, input: {}, at: 1,
      questions: [{ question: Q, options: [{ label: 'Sì' }, { label: 'No' }] }] } as unknown as PendingRequest;
    const item = (yesOption: string) => [{ kind: 'artifact', askId: 'q1', title: 'Piano', summary: 'Il piano', ui: { component: 'brief', props: { done: ['Piano scritto'], ifYes: 'Parto', ifNo: 'Lo rivedo', yesOption, noOption: 'Request Changes' } } }] as unknown as ChatItem[];
    expect(phoneQuestionReserved(p, () => item('Approve Plan'))).toBe(false);
    expect(phoneQuestionReserved(p, () => item('Approve and merge'))).toBe(true);
  });
});

describe('Group Q gate: short choices and visual approvals', () => {
  it('Claude accepts 3 short options without a brief, and refuses a visual approval without visuals', async () => {
    const sink = recSink();
    const claude = new ClaudeSession({ chatId: 'w', cwd: '.', yesNo: true, briefReady: () => false, briefVisuals: () => false }, sink) as unknown as ClaudeWire;
    const reply = vi.spyOn(claude, 'write').mockImplementation(() => {});
    await claude.onControlRequest({ request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't1',
      input: { questions: [{ question: 'Che layout uso?', options: [{ label: 'Due colonne (consigliato)' }, { label: 'Una colonna' }, { label: 'Schede' }] }] } } });
    expect(reply).not.toHaveBeenCalled();
    expect(sink.pendings).toHaveLength(1);

    const claude2 = new ClaudeSession({ chatId: 'w2', cwd: '.', yesNo: true, briefReady: () => true, briefVisuals: () => false }, sink) as unknown as ClaudeWire;
    const reply2 = vi.spyOn(claude2, 'write').mockImplementation(() => {});
    await claude2.onControlRequest({ request_id: 'r2', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't2',
      input: { questions: [{ question: 'Le slide vanno bene?', options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] } } });
    expect(JSON.stringify(reply2.mock.calls.at(-1))).toContain('slides');
  });

  it('validates inline IMAGE_REF paths in main across Claude, ACP cursor/ask_question and ACP ask_user', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-visual-gate-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-visual-outside-'));
    try {
      const validPng = path.join(root, 'after.png');
      const outsidePng = path.join(outside, 'leak.png');
      const missingPng = path.join(root, 'missing.png');
      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
      fs.writeFileSync(validPng, pngBytes);
      fs.writeFileSync(outsidePng, pngBytes);

      const roots = askImageRoots({ userData: root, repos: [] });
      const artifacts = new Artifacts({
        dir: path.join(root, 'artifacts'),
        chats: () => [],
        emit: () => {},
        imageProblem: p => { const r = readAskImage(p, roots); return r.kind === 'image' ? null : r.reason; },
      });

      // Claude: missing and outside-root inline refs are refused; valid existing PNG passes
      const claudeSink = recSink();
      const claude = new ClaudeSession({ chatId: 'w', cwd: '.', yesNo: true, briefReady: () => true, briefVisuals: paths => artifacts.briefVisuals('w', paths) }, claudeSink) as unknown as ClaudeWire;
      const claudeReply = vi.spyOn(claude, 'write').mockImplementation(() => {});
      await claude.onControlRequest({ request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't1',
        input: { questions: [{ question: `Lo screenshot ${missingPng} va bene?`, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] } } });
      expect(claudeSink.pendings).toHaveLength(0);
      expect(JSON.stringify(claudeReply.mock.calls.at(-1))).toContain('images [{path, caption}]');
      await claude.onControlRequest({ request_id: 'r2', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't2',
        input: { questions: [{ question: `Lo screenshot ${outsidePng} va bene?`, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] } } });
      expect(claudeSink.pendings).toHaveLength(0);
      await claude.onControlRequest({ request_id: 'r3', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't3',
        input: { questions: [{ question: `Lo screenshot ${validPng} va bene?`, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] } } });
      expect(claudeSink.pendings).toHaveLength(1);

      // Cap alignment (8-image slice):
      // (a) 8 missing distinct inline refs + 9th valid PNG -> refused by main gate AND omitted by renderer
      const missing8 = Array.from({ length: 8 }, (_, i) => path.join(root, `missing-${i + 1}.png`));
      const nineInline = [...missing8, validPng].join(' ');
      await claude.onControlRequest({ request_id: 'r4', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't4',
        input: { questions: [{ question: `Lo screenshot ${nineInline} va bene?`, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] } } });
      expect(claudeSink.pendings).toHaveLength(1);
      expect(JSON.stringify(claudeReply.mock.calls.at(-1))).toContain('images [{path, caption}]');
      const renderedNoBrief = questionVisuals({ id: 'r4', questions: [{ question: `Lo screenshot ${nineInline} va bene?`, multiSelect: false, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] }, []);
      expect(renderedNoBrief.images.map(i => i.path)).not.toContain(validPng);

      // (b) 8 missing distinct inline refs + valid brief PNG -> brief images sit first, so BOTH main gate accepts AND renderer displays it
      const artifactsCap = new Artifacts({
        dir: path.join(root, 'artifacts-cap'),
        chats: () => [{ id: 'wc', title: 'W', cwd: root, state: 'waiting' } as never],
        emit: () => {},
        imageProblem: p => { const r = readAskImage(p, roots); return r.kind === 'image' ? null : r.reason; },
      });
      artifactsCap.show('wc', {
        title: 'Shot',
        summary: 'Summary',
        component: 'brief',
        target: 'next-ask',
        props: { done: ['Done'], ifYes: 'Yes', ifNo: 'No', images: [{ path: validPng, caption: 'After' }] },
      });
      const claudeCapSink = recSink();
      const claudeCap = new ClaudeSession({ chatId: 'wc', cwd: '.', yesNo: true, briefReady: () => artifactsCap.hasBrief('wc'), briefVisuals: paths => artifactsCap.briefVisuals('wc', paths) }, claudeCapSink) as unknown as ClaudeWire;
      const inline8 = missing8.join(' ');
      await claudeCap.onControlRequest({ request_id: 'r5', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't5',
        input: { questions: [{ question: `Lo screenshot ${inline8} va bene?`, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] } } });
      expect(claudeCapSink.pendings).toHaveLength(1);
      const briefItem = { ...artifactsCap.items('wc')[0]!, askId: 'r5' } as unknown as ChatItem;
      const renderedWithBrief = questionVisuals({ id: 'r5', questions: [{ question: `Lo screenshot ${inline8} va bene?`, multiSelect: false, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] }, [briefItem]);
      expect(renderedWithBrief.images).toHaveLength(8);
      expect(renderedWithBrief.images[0]!.path).toBe(validPng);
      artifactsCap.stop();

      // ACP cursor/ask_question: missing inline ref refused, valid inline ref accepted
      const acpSink = recSink();
      const acp = new AcpSession({ chatId: 'w', cwd: '.', engineId: 'cursor', label: 'Cursor', args: ['acp'], yesNo: true, briefReady: () => true, briefVisuals: paths => artifacts.briefVisuals('w', paths) }, acpSink) as unknown as AcpWire & { proc: unknown; askUser: AcpSession['askUser'] };
      const acpReply = vi.spyOn(acp, 'write').mockImplementation(() => {});
      await acp.onAgentRequest('7', 'cursor/ask_question', { questions: [{ id: 'q', prompt: `Il mockup ${missingPng} va bene?`, options: [{ id: 'y', label: 'Sì (consigliato)' }, { id: 'n', label: 'No' }] }] });
      expect(acpSink.pendings).toHaveLength(0);
      expect(JSON.stringify(acpReply.mock.calls.at(-1))).toContain('images [{path, caption}]');
      await acp.onAgentRequest('8', 'cursor/ask_question', { questions: [{ id: 'q', prompt: `Il mockup ${validPng} va bene?`, options: [{ id: 'y', label: 'Sì (consigliato)' }, { id: 'n', label: 'No' }] }] });
      expect(acpSink.pendings).toHaveLength(1);

      // ACP app/ask_user (e.g. OpenCode): missing inline ref in option description refused, valid inline ref accepted
      const opencodeSink = recSink();
      const opencode = new AcpSession({ chatId: 'w', cwd: '.', engineId: 'opencode', label: 'OpenCode', args: ['acp'], appAsk: true, yesNo: true, briefReady: () => true, briefVisuals: paths => artifacts.briefVisuals('w', paths) }, opencodeSink) as unknown as { proc: unknown; askUser: AcpSession['askUser'] };
      opencode.proc = {};
      const refused = await opencode.askUser({ question: 'La schermata va bene?', options: [{ label: 'Sì (consigliato)', description: `![Shot](${missingPng})` }, { label: 'No' }] });
      expect(refused).toContain('images [{path, caption}]');
      const accepted = await opencode.askUser({ question: 'La schermata va bene?', options: [{ label: 'Sì (consigliato)', description: `![Shot](${validPng})` }, { label: 'No' }] });
      expect(accepted).toBeNull();
      expect(opencodeSink.pendings).toHaveLength(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
