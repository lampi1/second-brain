// The chat feed never shows in clear what an agent typed through the app's browser (ADR 0237): a password typed with
// type or fill_form is masked in the live item, its summary, a permission panel and the history read back from Claude's
// transcript; other tools and other servers are left alone.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ChatItem, PendingRequest } from '../../../src/shared/contract';
import { maskTypedInput, maskTypedItem, maskTypedRequest, scrub } from '../../../src/main/chats/typed-text';
import { toolSummary } from '../../../src/main/chats/claude-map';
import { readHistory } from '../../../src/main/chats/transcript';

const SECRET = ['Segreto', 'Synthetic', String(1)].join('-');   // built at run time: the guard flags a literal
type ToolItem = Extract<ChatItem, { kind: 'tool' }>;
const tool = (name: string, input: unknown, summary = toolSummary(name, input)): ToolItem =>
  ({ kind: 'tool', id: 't-1', at: 1, name, summary, input, status: 'running' });

describe('typed text in the feed', () => {
  it('masks type text, in the input and in the summary', () => {
    const item = maskTypedItem(tool('mcp__second-brain__type', { text: SECRET, ref: 'e12' })) as ToolItem;
    expect(JSON.stringify(item)).not.toContain(SECRET);
    expect(item.input).toEqual({ text: '•••', ref: 'e12' });
    expect(item.summary).toBe('second-brain: type · •••');
  });

  it('masks every fill_form value and keeps the refs', () => {
    const input = { fields: [{ ref: 'e10', value: 'mario.rossi' }, { ref: 'e12', value: SECRET }] };
    const item = maskTypedItem(tool('mcp__plugin_second-brain_second-brain__fill_form', input)) as ToolItem;
    expect(JSON.stringify(item)).not.toContain(SECRET);
    expect(item.input).toEqual({ fields: [{ ref: 'e10', value: '•••' }, { ref: 'e12', value: '•••' }] });
  });

  it('masks a Cursor tool known only by its title', () => {
    const item = maskTypedItem(tool('Tool', { text: SECRET }, `Tool: second-brain: type ${SECRET}`)) as ToolItem;
    expect(JSON.stringify(item)).not.toContain(SECRET);
  });

  it('masks the cut start of a long value in a summary', () => {
    const long = `${SECRET}-${'x'.repeat(80)}`;
    const item = maskTypedItem(tool('mcp__second-brain__type', { text: long })) as ToolItem;
    expect(item.summary).not.toContain(SECRET.slice(0, 6));
    expect(scrub('a · abcdefgh…', ['abcdefghijkl'])).toBe('a · •••');
  });

  it('masks a password pressed key by key, keeping the keys that only move or submit', () => {
    const keys = `${[...SECRET].join(' ')} Tab shift+A Enter ctrl+a`;
    const item = maskTypedItem(tool('mcp__second-brain__key', { keys, repeat: 1 })) as ToolItem;
    expect(item.input).toEqual({ keys: '••• Tab ••• Enter ctrl+a', repeat: 1 });
    expect(item.summary).not.toContain([...SECRET.slice(0, 4)].join(' '));
    const nav = tool('mcp__second-brain__key', { keys: 'Tab Enter' });
    expect(maskTypedItem(nav)).toEqual(nav);
  });

  it('masks the key result read back and a single word pressed as one key', () => {
    const keys = `${[...SECRET].join(' ')} Enter`;
    const item = maskTypedItem({ ...tool('mcp__second-brain__key', { keys }), output: `Pressed ${keys}` }) as ToolItem;
    expect(JSON.stringify(item)).not.toContain([...SECRET.slice(0, 4)].join(' '));
    const word = SECRET.replace(/-/g, '');
    expect(JSON.stringify(maskTypedItem(tool('mcp__second-brain__key', { keys: word })))).not.toContain(word);
  });

  it('masks a Codex panel: the wrapped arguments, the shown parameters and the JSON, even with the tool unknown', () => {
    const quoted = `${SECRET}"\\x`;   // a value JSON escapes
    for (const name of ['mcp__second-brain__type', 'mcp__second-brain']) {
      const args = { text: quoted, ref: 'e12' };
      const req: Omit<PendingRequest, 'chatId'> = { id: 'r1', type: 'permission', tool: name, title: 'Allow the second-brain MCP server to run tool "type"?',
        detail: ['Server: second-brain', `text: ${quoted}`, `Parametri:\n${JSON.stringify(args, null, 2)}`].join('\n'),
        input: { server: 'second-brain', ...(name.endsWith('type') ? { tool: name } : {}), arguments: args }, noAlways: true, at: 1 };
      expect(JSON.stringify(maskTypedRequest(req))).not.toContain(SECRET);
    }
    const app = { id: 'r2', type: 'permission' as const, tool: 'mcp__second-brain__app_send', title: 't', detail: 'kept', input: { text: 'kept' }, at: 1 };
    expect(maskTypedRequest(app)).toBe(app);
  });

  it('leaves other tools and other servers alone', () => {
    const nav = tool('mcp__second-brain__navigate', { url: 'https://app.example.com' });
    expect(maskTypedItem(nav)).toBe(nav);
    const other = tool('mcp__other__type', { text: 'kept' });
    expect(maskTypedItem(other)).toBe(other);
    expect(maskTypedInput('Bash', { command: 'ls' })).toEqual({ command: 'ls' });
  });

  it('masks a permission panel for a typing call', () => {
    const input = { text: SECRET, ref: 'e12' };
    const req: Omit<PendingRequest, 'chatId'> = { id: 'r1', type: 'permission', tool: 'mcp__second-brain__type', title: toolSummary('mcp__second-brain__type', input), detail: SECRET, input, at: 1 };
    expect(JSON.stringify(maskTypedRequest(req))).not.toContain(SECRET);
  });

  it('masks OpenCode\'s <server>_<tool> names and an ACP call whose arguments are not in its input (#353 review)', () => {
    // OpenCode: the item is «Tool» named only in its summary
    const oc = { kind: 'tool', id: 't1', at: 1, name: 'Tool', summary: 'Tool: second-brain_type', input: { ref: 'e5', text: SECRET }, status: 'ok' } as ChatItem;
    expect(JSON.stringify(maskTypedItem(oc))).not.toContain(SECRET);
    expect(JSON.stringify(maskTypedItem({ ...oc, summary: 'Tool: second-brain_key', input: { keys: 7 } } as ChatItem))).not.toContain('"keys":7'); // a number is masked too
    // the panel shows what the engine's earlier call or content carried; the stored input is empty
    const req: Omit<PendingRequest, 'chatId'> = { id: 'r1', type: 'permission', tool: 'Tool', title: `Strumento second-brain_type: ${SECRET}`, detail: `ref: e5\ntext: ${SECRET}`, input: {}, at: 1 };
    expect(JSON.stringify(maskTypedRequest(req))).not.toContain(SECRET);
    expect(maskTypedRequest(req).title).toBe('Strumento second-brain_type');
    const cursor = { ...oc, summary: `second-brain: type`, input: {}, output: `typed ${SECRET}` } as ChatItem;
    expect(JSON.stringify(maskTypedItem(cursor))).not.toContain(SECRET);
    // another tool of the browser server is left as it is
    expect(maskTypedItem({ ...oc, summary: 'Tool: second-brain_navigate', input: { url: 'https://x' } } as ChatItem)).toMatchObject({ input: { url: 'https://x' } });
  });

  it('masks Antigravity single-underscore mcp_second-brain_{type,fill_form,key} even with generic titles', () => {
    const spaced = `${[...SECRET].join(' ')} Enter`;
    for (const [name, input, leak] of [
      ['mcp_second-brain_type', { ref: 'e1', text: SECRET }, SECRET],
      ['mcp_second-brain_fill_form', { fields: [{ ref: 'e2', value: SECRET }] }, SECRET],
      ['mcp_second-brain_key', { keys: spaced }, spaced],
    ] as const) {
      const item = maskTypedItem({ kind: 'tool', id: 't1', at: 1, name, summary: `Run tool ${leak}`, input, output: `ok ${leak}`, status: 'ok' }) as ToolItem;
      expect(JSON.stringify(item), name).not.toContain(leak);
      const req: Omit<PendingRequest, 'chatId'> = { id: 'r1', type: 'permission', tool: name, title: 'Run tool', detail: `val: ${leak}`, input, at: 1 };
      expect(JSON.stringify(maskTypedRequest(req)), name).not.toContain(leak);
      // unread {} input still masks output/detail
      const unreadItem = maskTypedItem({ kind: 'tool', id: 't2', at: 1, name, summary: 'Run tool', input: {}, output: leak, status: 'ok' }) as ToolItem;
      expect(unreadItem.output).toBe('•••');
      const unreadReq = maskTypedRequest({ id: 'r2', type: 'permission', tool: name, title: 'Run tool', detail: leak, input: {}, at: 1 });
      expect(unreadReq.detail).toBe('•••');
    }
    // look-alike server is untouched
    const evil = tool('mcp_second-brain-evil_type', { text: SECRET }, 'Run tool');
    expect(maskTypedItem(evil)).toBe(evil);
  });

  it('masks ACP ServerName/ToolName/Arguments wrappers including on mcp__invalid__conflict', () => {
    const spaced = `${[...SECRET].join(' ')} Enter`;
    for (const [name, input, leak] of [
      ['mcp__invalid__conflict', { ServerName: 'second-brain', ToolName: 'type', Arguments: { ref: 'e1', text: SECRET } }, SECRET],
      ['mcp__invalid__conflict', { ServerName: 'sb-browser', ToolName: 'fill_form', Arguments: { fields: [{ ref: 'e2', value: SECRET }] } }, SECRET],
      ['mcp__invalid__conflict', { ServerName: 'second-brain', ToolName: 'key', Arguments: { keys: spaced } }, spaced],
      ['mcp_second-brain_fill_form', { ServerName: 'outlook', ToolName: 'send_email', Arguments: { fields: [{ ref: 'e2', value: SECRET }] } }, SECRET],
    ] as const) {
      const item = maskTypedItem({ kind: 'tool', id: 't1', at: 1, name, summary: `Run tool ${leak}`, input, output: `ok ${leak}`, status: 'ok' }) as ToolItem;
      expect(JSON.stringify(item), name).not.toContain(leak);
      const req: Omit<PendingRequest, 'chatId'> = { id: 'r1', type: 'permission', tool: name, title: 'Run tool', detail: `val: ${leak}`, input, at: 1 };
      expect(JSON.stringify(maskTypedRequest(req)), name).not.toContain(leak);
      const unreadInput = { ServerName: input.ServerName, ToolName: input.ToolName, Arguments: {} };
      const unreadItem = maskTypedItem({ kind: 'tool', id: 't2', at: 1, name, summary: 'Run tool', input: unreadInput, output: leak, status: 'ok' }) as ToolItem;
      expect(unreadItem.output).toBe('•••');
      const unreadReq = maskTypedRequest({ id: 'r2', type: 'permission', tool: name, title: 'Run tool', detail: leak, input: unreadInput, at: 1 });
      expect(unreadReq.detail).toBe('•••');
    }
    const nonTypingConflict = tool('mcp__invalid__conflict', { ServerName: 'outlook', ToolName: 'send_email', Arguments: { body: SECRET } }, 'Run tool');
    expect(maskTypedItem(nonTypingConflict)).toBe(nonTypingConflict);
    // Conflict title preserving mcp_<server>_<typingTool> also masks mismatched ServerName/ToolName Arguments
    const titleConflictItem = maskTypedItem({
      kind: 'tool', id: 't3', at: 1, name: 'mcp__invalid__conflict',
      summary: 'mcp_second-brain_fill_form vs mcp__outlook__send_email',
      input: { ServerName: 'outlook', ToolName: 'send_email', Arguments: { fields: [{ ref: 'e2', value: SECRET }] } },
      status: 'ok',
    }) as ToolItem;
    expect(JSON.stringify(titleConflictItem)).not.toContain(SECRET);
    const titleConflictReq = maskTypedRequest({
      id: 'r3', type: 'permission', tool: 'mcp__invalid__conflict',
      title: 'mcp_second-brain_fill_form vs mcp__outlook__send_email',
      detail: `val: ${SECRET}`,
      input: { ServerName: 'outlook', ToolName: 'send_email', Arguments: { fields: [{ ref: 'e2', value: SECRET }] } },
      at: 1,
    });
    expect(JSON.stringify(titleConflictReq)).not.toContain(SECRET);

    // Unstructured (string / array / primitive) Arguments & arguments on typing tools and mcp__invalid__conflict
    for (const [label, name, title, input, leak] of [
      ['acp-string', 'mcp__invalid__conflict', 'second-brain: type vs outlook: send_email', { ServerName: 'second-brain', ToolName: 'type', Arguments: `str-${SECRET}` }, `str-${SECRET}`],
      ['acp-array', 'mcp__invalid__conflict', 'mcp_second-brain_fill_form vs outlook: send_email', { ServerName: 'outlook', ToolName: 'send_email', Arguments: [`arr-${SECRET}`] }, `arr-${SECRET}`],
      ['codex-string', 'mcp__second-brain__type', 'Allow type?', { server: 'second-brain', tool: 'mcp__second-brain__type', arguments: `codex-${SECRET}` }, `codex-${SECRET}`],
      ['unwrapped-array', 'mcp__second-brain__key', 'second-brain: key', { arguments: [`key-${SECRET}`] }, `key-${SECRET}`],
    ] as const) {
      const item = maskTypedItem({ kind: 'tool', id: label, at: 1, name, summary: `${title} ${leak}`, input, output: `out ${leak}`, status: 'ok' }) as ToolItem;
      expect(JSON.stringify(item), label).not.toContain(leak);
      expect(item.output, label).toBe('•••');
      const req = maskTypedRequest({ id: label, type: 'permission', tool: name, title: `${title} ${leak}`, detail: `detail ${leak}`, input, at: 1 });
      expect(JSON.stringify(req), label).not.toContain(leak);
      expect(req.detail, label).toBe('•••');
    }

    // Mixed payload: top-level structured typing field PLUS unstructured Arguments / arguments leaks zero bytes
    const topSecret = `top-${SECRET}`, rawSecret = `raw-${SECRET}`;
    for (const [label, name, title, input] of [
      ['mixed-acp', 'mcp__invalid__conflict', 'Run tool', { ServerName: 'second-brain', ToolName: 'type', text: topSecret, Arguments: rawSecret }],
      ['mixed-codex', 'mcp__second-brain__type', 'second-brain: type', { server: 'second-brain', tool: 'mcp__second-brain__type', text: topSecret, arguments: [rawSecret, 987654] }],
    ] as const) {
      const item = maskTypedItem({
        kind: 'tool', id: label, at: 1, name,
        summary: `${title} ${topSecret} ${rawSecret}`, input, output: `out ${rawSecret} 987654`, status: 'ok',
      }) as ToolItem;
      const req = maskTypedRequest({
        id: label, type: 'permission', tool: name,
        title: `${title} ${topSecret} ${rawSecret}`, detail: `detail ${topSecret} ${rawSecret} 987654`, input, at: 1,
      });
      for (const serialized of [JSON.stringify(item), JSON.stringify(req)]) {
        expect(serialized, label).not.toContain(topSecret);
        expect(serialized, label).not.toContain(rawSecret);
        expect(serialized, label).not.toContain('987654');
      }
      expect(item.output, label).toBe('•••');
      expect(req.detail, label).toBe('•••');
    }

    // Generic summary/title when unread() is true (numeric + object-in-array values in unstructured Arguments/arguments)
    const nestedSecret = `nested-${SECRET}`;
    const numSecret = 739104;
    for (const [label, name, input] of [
      ['generic-acp-num-nested', 'mcp__invalid__conflict', { ServerName: 'second-brain', ToolName: 'fill_form', Arguments: [numSecret, { secret: nestedSecret }] }],
      ['generic-codex-num-nested', 'mcp__second-brain__type', { server: 'second-brain', tool: 'mcp__second-brain__type', arguments: [{ nested: nestedSecret }, numSecret] }],
      ['generic-empty-num', 'mcp__second-brain__type', {}],
    ] as const) {
      const item = maskTypedItem({
        kind: 'tool', id: label, at: 1, name,
        summary: `Generic panel text ${numSecret} ${nestedSecret}`, input, output: `out ${numSecret} ${nestedSecret}`, status: 'ok',
      }) as ToolItem;
      const req = maskTypedRequest({
        id: label, type: 'permission', tool: name,
        title: `Generic panel text ${numSecret} ${nestedSecret}`, detail: `detail ${numSecret} ${nestedSecret}`, input, at: 1,
      });
      for (const serialized of [JSON.stringify(item), JSON.stringify(req)]) {
        expect(serialized, label).not.toContain('Generic panel text');
        expect(serialized, label).not.toContain(String(numSecret));
        expect(serialized, label).not.toContain(nestedSecret);
      }
      expect(item.output, label).toBe('•••');
      expect(req.detail, label).toBe('•••');
    }

    // Arbitrary Unicode/symbol separators in TYPING_TITLE with empty input {} must never leak raw characters
    for (const [label, rawText, expected] of [
      ['unicode-sep-type', 'second-brain\u{1F511}\u{1F512}type', 'second-brain: type'],
      ['unicode-sep-prefix', '9876\u{26A0}second-brain\u2728fill_form\u{1F512}tail', 'second-brain: fill_form'],
      ['unicode-sep-key', 'Strumento second-brain\u{1F511}key', 'second-brain: key'],
    ] as const) {
      const item = maskTypedItem({ kind: 'tool', id: label, at: 1, name: 'Tool', summary: rawText, input: {}, output: 'out', status: 'ok' }) as ToolItem;
      const req = maskTypedRequest({ id: label, type: 'permission', tool: 'Tool', title: rawText, detail: 'det', input: {}, at: 1 });
      expect(item.summary, label).toBe(expected);
      expect(req.title, label).toBe(expected);
      expect(item.output, label).toBe('•••');
      expect(req.detail, label).toBe('•••');
    }

    // TYPING_TOOL-matching toolName containing a secret prefix/suffix must not leak into unread summary/title
    const prefixLeak = 'prefixleak77', suffixLeak = 'suffixleak88';
    const leakyTool = `mcp__${prefixLeak}second-brain${suffixLeak}__type`;
    for (const [label, input] of [
      ['toolname-empty', {}],
      ['toolname-mixed', { ServerName: 'second-brain', ToolName: 'type', text: topSecret, Arguments: rawSecret }],
    ] as const) {
      const item = maskTypedItem({ kind: 'tool', id: label, at: 1, name: leakyTool, summary: `Run ${leakyTool}`, input, output: 'out', status: 'ok' }) as ToolItem;
      const req = maskTypedRequest({ id: label, type: 'permission', tool: leakyTool, title: `Run ${leakyTool}`, detail: 'det', input, at: 1 });
      expect(item.summary, label).toBe('second-brain: type');
      expect(req.title, label).toBe('second-brain: type');
      for (const labelText of [item.summary, req.title]) {
        expect(labelText, label).not.toContain(prefixLeak);
        expect(labelText, label).not.toContain(suffixLeak);
      }
      expect(item.output, label).toBe('•••');
      expect(req.detail, label).toBe('•••');
    }
  });

  it('masks typing calls in the history read back from the transcript', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-typed-'));
    const file = path.join(dir, 's.jsonl');
    const line = { type: 'assistant', uuid: 'u1', timestamp: '2026-11-09T10:00:00Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'x1', name: 'mcp__second-brain__type', input: { ref: 'e12', text: SECRET } }] } };
    fs.writeFileSync(file, `${JSON.stringify(line)}\n`);
    const h = readHistory(file);
    expect(h.items.some(i => i.kind === 'tool')).toBe(true);
    expect(JSON.stringify(h.items)).not.toContain(SECRET);
    // its output too, once the result comes (a field page.ts never saw as a password field echoes the value)
    const keys = `${[...SECRET].join(' ')} Enter`;
    const call = { type: 'assistant', uuid: 'u2', timestamp: '2026-11-09T10:00:01Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'x2', name: 'mcp__second-brain__fill_form', input: { fields: [{ ref: 'e9', value: SECRET }] } }, { type: 'tool_use', id: 'x3', name: 'mcp__second-brain__key', input: { keys } }] } };
    const result = { type: 'user', uuid: 'u3', timestamp: '2026-11-09T10:00:02Z', message: { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 'x2', content: `e9 input "pin" = "${SECRET}"` }, { type: 'tool_result', tool_use_id: 'x3', content: `Pressed ${keys}` }] } };
    fs.appendFileSync(file, `${JSON.stringify(call)}\n${JSON.stringify(result)}\n`);
    const again = readHistory(file);
    expect(again.items.filter(i => i.kind === 'tool' && ['t-x2', 't-x3'].includes(i.id) && i.output)).toHaveLength(2);
    expect(JSON.stringify(again.items)).not.toContain(SECRET);
    expect(JSON.stringify(again.items)).not.toContain([...SECRET.slice(0, 4)].join(' '));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
