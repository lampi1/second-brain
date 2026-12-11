// What an agent types into a page through the app's browser (type, fill_form, key) never reaches the chat feed in clear:
// since agents sign in by themselves on every host (ADR 0237) that text can be a password, and the feed is shown,
// persisted and read back. The tool input keeps its refs with every typed value replaced by "•••" (for key, each run of
// character strokes: "s e c r e t Enter" → "••• Enter"), and the row's summary or panel title loses any copy of them. The page side masks password values on its own (browser/page.ts).
// Pure, unit-tested (test/unit/chats/typed-text.test.ts); used by manager-sink.ts (live items and permission panels)
// transcript.ts (history read back from Claude's transcript) and wire-record.ts (the recorded engine wires).
import type { ChatItem, PendingRequest } from '../../shared/contract';
import { maskKeys } from '../browser/keys';

export { maskKeys };

type Obj = Record<string, unknown>;
const MASK = '•••';
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});

/** The app's browser server under any engine's naming: mcp__second-brain__type (Claude, Codex), a plugin prefix,
 *  Antigravity's single-underscore mcp_second-brain_type, the demo's sb-browser, an optional browser_ tool prefix. */
const TYPING_TOOL = /^(?:mcp__[\w-]*?(?:second-brain|sb-browser)[\w-]*?__|mcp_(?:second-brain|sb-browser)_)(?:browser_)?(type|fill_form|key)$/i;
/** Cursor (ACP) names a tool by its kind and puts "<server>: <tool>" in the title; OpenCode writes "<server>_<tool>"; conflicts include "mcp_<server>_<tool>". */
const TYPING_TITLE = /(?:^|[^\w-]|mcp__?)(?:second-brain|sb-browser)(?:__|_|\W+)(?:browser_)?(type|fill_form|key)\b/i;
/** Benign labels that may precede a typing tool's title before the server/tool identifier itself. */
const SAFE_TITLE_PREFIX = /^(?:Tool|Strumento|Run|Running):?$/i;

/** Returns a safe fixed/truncated label when typing arguments are unreadable or unstructured: if TYPING_TITLE
 *  isolates the tool name (after at most a benign label prefix), returns up to the end of the tool name; if
 *  untrusted text precedes it or the title is generic, never returns raw generic summary/title text. */
function unreadLabel(text: string, toolName: string, kind: Typing): string {
  const m = TYPING_TITLE.exec(text);
  if (m) {
    const before = text.slice(0, m.index).trim();
    return !before || SAFE_TITLE_PREFIX.test(before) ? text.slice(0, m.index + m[0].length) : m[0].replace(/^[^\w-]+/, '');
  }
  if (TYPING_TOOL.test(toolName)) return toolName;
  return kind === 'any' ? MASK : `second-brain: ${kind}`;
}

/** The app's browser server named without its tool: Codex's panel when two of its calls run at once (codex.ts). */
const BROWSER_SERVER = /^mcp__(?:(?!__)[\w-])*(?:second-brain|sb-browser)(?:(?!__)[\w-])*$/i;   // no "__<tool>" after it
const ACP_WRAPPER_SERVER = /^(?:second-brain|sb-browser)$/i;
const ACP_WRAPPER_TOOL = /^(?:browser_)?(type|fill_form|key)$/i;

/** Which typing tool a call is ('' for any other tool; 'any' for a call of the browser server whose tool is unknown). */
export type Typing = 'type' | 'fill_form' | 'key' | 'any';
export function typingTool(name: string, title = '', input?: unknown): Typing | '' {
  const m = TYPING_TOOL.exec(name) ?? TYPING_TITLE.exec(title);
  if (m) return m[1]!.toLowerCase() as Typing;
  if (BROWSER_SERVER.test(name)) return 'any';
  const i = obj(input);
  if (typeof i.ServerName === 'string' && ACP_WRAPPER_SERVER.test(i.ServerName.trim()) && typeof i.ToolName === 'string') {
    const w = ACP_WRAPPER_TOOL.exec(i.ToolName.trim());
    if (w) return w[1]!.toLowerCase() as Typing;
  }
  return '';
}

/** The values a typing call writes into the page. */
function typedValues(kind: Typing, input: unknown): string[] {
  const i = obj(input);
  if (kind === 'any') return (['type', 'fill_form', 'key'] as const).flatMap(k => typedValues(k, input));
  if (kind === 'key') return typeof i.keys === 'string' && maskKeys(i.keys) !== i.keys.trim() ? [i.keys] : [];
  if (kind === 'type') return typeof i.text === 'string' && i.text ? [i.text] : [];
  return (Array.isArray(i.fields) ? i.fields : []).map(f => obj(f).value).filter((v): v is string => typeof v === 'string' && v !== '');
}

/** A text with every copy of the values replaced (as written, whitespace-collapsed, JSON-escaped), a cut one ("abc…") included. */
export function scrub(text: string, values: string[]): string {
  let out = text;
  for (const v of values) {
    const flat = v.replace(/\s+/g, ' ').trim();
    for (const copy of [v, flat, JSON.stringify(v).slice(1, -1)]) if (copy) out = out.split(copy).join(MASK);
    // a summary cut at its limit keeps only the value's start before "…"
    if (out.endsWith('…') && flat.length >= 4) {
      const body = out.slice(0, -1);
      for (let n = Math.min(flat.length, body.length); n >= 4; n--) {
        if (body.endsWith(flat.slice(0, n))) { out = `${body.slice(0, -n)}${MASK}`; break; }
      }
    }
  }
  return out;
}

/** The input of a typing call with its values masked; any other input as it is. */
export function maskTypedInput(name: string, input: unknown, title = ''): unknown {
  const kind = typingTool(name, title, input);
  return kind ? maskArgs(kind, input) : input;
}

const isPlainObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isAcpWrapper = (i: Obj): boolean => typeof i.ServerName === 'string' && (i.Arguments !== undefined || typeof i.ToolName === 'string');
const hasUnstructuredWrap = (i: Obj): boolean =>
  (i.arguments !== undefined && !isPlainObj(i.arguments))
  || (isAcpWrapper(i) && i.Arguments !== undefined && !isPlainObj(i.Arguments));

const maskWrappedVal = (inner: Typing, val: unknown): unknown => {
  if (isPlainObj(val)) return maskArgs(inner, val);
  if (Array.isArray(val)) return val.length === 0 ? val : MASK;
  return val !== undefined && val !== '' ? MASK : val;
};

const rawValues = (v: unknown, depth = 0): string[] => {
  if (depth > 6) return [];
  if (typeof v === 'string') return v ? [v] : [];
  if (typeof v === 'number' || typeof v === 'boolean') return [String(v)];
  if (Array.isArray(v)) return v.flatMap(x => rawValues(x, depth + 1));
  if (isPlainObj(v)) return Object.values(v).flatMap(x => rawValues(x, depth + 1));
  return [];
};

/** The arguments of a typing call of a known kind with what it types masked. Codex's panel wraps them as
 *  { server, tool, arguments } (codex.ts) and Antigravity's raw/conflicting wrapper wraps them as
 *  { ServerName, ToolName, Arguments }: both structured and unstructured arguments are masked. */
export function maskArgs(kind: Typing, input: unknown): unknown {
  if (!isPlainObj(input)) return maskWrappedVal(kind, input);
  let out: Obj = maskFlatArgs(kind, input) as Obj;
  if (input.arguments !== undefined) {
    const inner = typeof input.tool === 'string' ? typingTool(input.tool) || kind : kind;
    out = { ...out, arguments: maskWrappedVal(inner, input.arguments) };
  }
  if (isAcpWrapper(input) && input.Arguments !== undefined) {
    const inner = (typeof input.ToolName === 'string' ? ACP_WRAPPER_TOOL.exec(input.ToolName.trim())?.[1]?.toLowerCase() as Typing | undefined : undefined) || kind;
    out = { ...out, Arguments: maskWrappedVal(inner, input.Arguments) };
  }
  return out;
}

function maskFlatArgs(kind: Typing, input: unknown): unknown {
  const i = obj(input);
  if (kind === 'any') return (['type', 'fill_form', 'key'] as const).reduce<unknown>((x, k) => maskFlatArgs(k, x), input);
  // a value that is not text (a PIN as a number) is masked too
  if (kind === 'type') return i.text !== undefined && i.text !== '' ? { ...i, text: MASK } : input;
  if (kind === 'key') return typeof i.keys === 'string' ? (maskKeys(i.keys) !== i.keys.trim() ? { ...i, keys: maskKeys(i.keys) } : input) : i.keys !== undefined ? { ...i, keys: MASK } : input;
  if (!Array.isArray(i.fields)) return input;
  return { ...i, fields: i.fields.map(f => (f && typeof f === 'object' && 'value' in f ? { ...(f as Obj), value: MASK } : f)) };
}

/** The values typed, read through Codex's { server, tool, arguments } and Antigravity's { ServerName, ToolName, Arguments } wrappers too. */
function valuesOf(kind: Typing, input: unknown): string[] {
  const i = obj(input);
  const found: string[] = [];
  if (isPlainObj(i.arguments)) found.push(...typedValues(typeof i.tool === 'string' ? typingTool(i.tool) || kind : kind, i.arguments));
  else found.push(...rawValues(i.arguments));
  if (isAcpWrapper(i)) {
    if (isPlainObj(i.Arguments)) {
      const inner = (typeof i.ToolName === 'string' ? ACP_WRAPPER_TOOL.exec(i.ToolName.trim())?.[1]?.toLowerCase() as Typing | undefined : undefined) || kind;
      found.push(...typedValues(inner, i.Arguments));
    } else found.push(...rawValues(i.Arguments));
  }
  return [...found, ...typedValues(kind, i)];
}

/** A typing call whose input carries unreadable or unstructured arguments (missing fields, non-string value,
 *  or unstructured string/array/primitive Arguments/arguments): output/detail must be redacted even when mixed
 *  with valid top-level fields. */
function unread(kind: Typing, input: unknown): boolean {
  const raw = obj(input);
  if (hasUnstructuredWrap(raw)) return true;
  const i = isPlainObj(raw.arguments)
    ? raw.arguments
    : isAcpWrapper(raw) ? obj(raw.Arguments) : raw;
  const eff = isAcpWrapper(raw) && typeof raw.ToolName === 'string'
    ? (ACP_WRAPPER_TOOL.exec(raw.ToolName.trim())?.[1]?.toLowerCase() as Typing | undefined) || kind
    : kind;
  if (eff === 'key') return typeof i.keys !== 'string';
  if (eff === 'type') return typeof i.text !== 'string';
  if (eff === 'fill_form') return !Array.isArray(i.fields) || i.fields.some(f => obj(f).value !== undefined && typeof obj(f).value !== 'string');
  return typeof i.text !== 'string' && typeof i.keys !== 'string' && !Array.isArray(i.fields);
}

/** A feed item with what a typing call wrote masked in its input, summary and output; any other item as it is. */
export function maskTypedItem(item: ChatItem): ChatItem {
  if (item.kind !== 'tool') return item;
  const kind = typingTool(item.name, item.summary, item.input);
  if (!kind) return item;
  const values = valuesOf(kind, item.input);
  // unreadable or unstructured arguments: use safe label (never raw generic text) & redact output
  if (unread(kind, item.input)) {
    const summary = scrub(unreadLabel(item.summary, item.name, kind), values);
    return { ...item, input: maskArgs(kind, item.input), summary, ...(typeof item.output === 'string' ? { output: MASK } : {}) };
  }
  if (!values.length) return item;   // nothing typed (only named keys, or another tool of the browser server)
  return { ...item, input: maskArgs(kind, item.input), summary: scrub(item.summary, values),
    ...(typeof item.output === 'string' ? { output: scrub(item.output, values) } : {}) };
}

/** A permission panel for a typing call with its input, title and detail masked. */
export function maskTypedRequest<T extends Omit<PendingRequest, 'chatId'>>(req: T): T {
  const kind = typingTool(req.tool, req.title, req.input);
  if (!kind) return req;
  const values = valuesOf(kind, req.input);
  if (unread(kind, req.input)) {
    const title = scrub(unreadLabel(req.title, req.tool, kind), values);
    return { ...req, input: maskArgs(kind, req.input), title, detail: MASK };
  }
  if (!values.length) return req;
  return { ...req, input: maskArgs(kind, req.input), title: scrub(req.title, values),
    ...(typeof req.detail === 'string' ? { detail: scrub(req.detail, values) } : {}) };
}
