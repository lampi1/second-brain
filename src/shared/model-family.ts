// Model family classification across engines: normalizes provider prefixes and model tokens into canonical families
// so review delegation and routing can avoid same-family self-review regardless of which engine hosts the model.
// Pure: used by shared/model-levels, main (agents/catalog, delegation), and renderer; tested in test/unit/shared/model-family.test.ts.
import type { Harness } from './contract';

const WRAPPER_PREFIXES = ['openrouter/', 'opencode/', 'azure/', 'bedrock/', 'vertex/'] as const;

const PROVIDER_PREFIXES: readonly [string, string][] = [
  ['anthropic/', 'anthropic'],
  ['openai/', 'openai'],
  ['google/', 'google'],
  ['xai/', 'xai'],
];

const TOKEN_FAMILIES: readonly [string, readonly string[]][] = [
  ['anthropic', ['claude', 'opus', 'sonnet', 'haiku', 'fable', 'mythos', 'anthropic']],
  ['openai', ['gpt', 'codex', 'oss', 'o1', 'o3', 'o4', 'openai']],
  ['google', ['gemini', 'google']],
  ['xai', ['grok', 'xai']],
  ['cursor', ['composer']],
  ['deepseek', ['deepseek']],
  ['qwen', ['qwen']],
  ['moonshot', ['kimi', 'moonshot']],
  ['minimax', ['minimax']],
  ['mistral', ['mistral', 'codestral', 'devstral']],
  ['meta', ['llama']],
  ['zhipu', ['glm', 'zhipu']],
];

const TOKEN_TO_FAMILY = new Map<string, string>(
  TOKEN_FAMILIES.flatMap(([family, tokens]) => tokens.map(t => [t, family] as const)),
);

const SINGLE_FAMILY_ENGINES: Record<string, string> = {
  claude: 'anthropic',
  codex: 'openai',
  antigravity: 'google',
};

const FAMILY_LABELS: Record<string, string> = {
  anthropic: 'Claude',
  openai: 'OpenAI',
  google: 'Gemini',
  xai: 'Grok',
  cursor: 'Cursor',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  moonshot: 'Kimi',
  mistral: 'Mistral',
  meta: 'Llama',
};

function stripWrappers(raw: string): string {
  let s = raw;
  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of WRAPPER_PREFIXES) {
      if (s.startsWith(prefix)) {
        s = s.slice(prefix.length);
        changed = true;
        break;
      }
    }
  }
  return s;
}

/** Canonical model family (e.g. 'anthropic', 'openai', 'google') for an engine + model pair, or null if unknown. */
export function modelFamily(engine: Harness, model: string | null | undefined): string | null {
  const raw = (model ?? '').trim().toLowerCase();
  if (!raw) return SINGLE_FAMILY_ENGINES[engine.trim().toLowerCase()] ?? null;

  const inner = stripWrappers(raw);
  for (const [prefix, family] of PROVIDER_PREFIXES) {
    if (inner.startsWith(prefix)) return family;
  }

  const tokens = inner.split(/[-_./\s]+/).filter(Boolean);
  for (const token of tokens) {
    const family = TOKEN_TO_FAMILY.get(token);
    if (family) return family;
  }

  const slash = inner.indexOf('/');
  if (slash > 0) {
    const provider = inner.slice(0, slash).trim();
    if (provider) return provider;
  }

  return null;
}

/** Whether two engine + model pairs belong to the same model family (falls back to engine + model equality if unknown). */
export function sameModelFamily(
  a: { engine: Harness; model: string | null | undefined },
  b: { engine: Harness; model: string | null | undefined },
): boolean {
  const fa = modelFamily(a.engine, a.model);
  const fb = modelFamily(b.engine, b.model);
  if (fa !== null && fb !== null) return fa === fb;
  const ma = (a.model ?? '').trim().toLowerCase();
  const mb = (b.model ?? '').trim().toLowerCase();
  return a.engine === b.engine && (!ma || !mb || ma === mb);
}

/** Human-readable label for a canonical model family, falling back to capitalized family or engine name. */
export function familyLabel(family: string | null | undefined, engine?: string): string {
  if (!family) return engine ?? 'sconosciuta';
  return FAMILY_LABELS[family] ?? (family.charAt(0).toUpperCase() + family.slice(1));
}
