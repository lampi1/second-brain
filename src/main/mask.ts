// Secret masking for the app log: token-shaped strings (API keys, JWTs, Authorization headers, ?token= values, per-chat
// MCP endpoint tokens, secret-named JSON fields, user:password@ in URLs) and the exact values the process registered
// never reach a log line. Back in the app with ADR 0385 (it lived in the routine engine's package since ADR 0175).
// Used by log.ts, which re-exports redact/addRedaction for the rest of the app (engines/secrets.ts registers keys).

const SECRET_PATTERNS: RegExp[] = [
  /\b(sk-[A-Za-z0-9_-]{16,})\b/g,                       // API keys
  /\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,})\b/g, // JWTs
  /(authorization["']?\s*[:=]\s*["']?)(bearer\s+|basic\s+)?[^\s"',}]+/gi,
  /([?&](?:token|access_token|code|password|pwd)=)[^&\s"]+/gi,
  /(\/mcp\/chat\/[^/\s"]+\/)[A-Za-z0-9_-]{8,}/g,          // per-chat MCP endpoint tokens
  /("(?:password|passwd|secret|apiKey|api_key|token|pat)"\s*:\s*")[^"]*(?=")/gi,
  /\b([a-z][a-z0-9+.-]{0,15}:\/\/)[^/\s:@"']{1,256}:[^/\s@"']{0,256}(?=@)/gi,  // user:password@ in URLs (bounded: no backtracking blow-up)
];

/** Every value the process registered: replaced in the app log whatever its shape. */
const known = new Set<string>();

/** Redacts this exact value from every later log line (an API key the app stores or reads). */
export function addRedaction(value: string, force = false): void {
  if (!value || (!force && value.length < 8)) return; // too short to be a key: redacting it would blank ordinary words
  known.add(value);
  known.add(JSON.stringify(value).slice(1, -1));
}

export function redact(s: string): string {
  let out = s;
  for (const k of known) if (out.includes(k)) out = out.split(k).join('[redacted]');
  for (const re of SECRET_PATTERNS) out = out.replace(re, (m, p1?: string) => (typeof p1 === 'string' && m.startsWith(p1) && p1 !== m ? `${p1}[redacted]` : '[redacted]'));
  return out;
}
