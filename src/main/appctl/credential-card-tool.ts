// app_show_credentials (ADR 0367, ADR 0392): the Orchestrator asks the app to show the user a card with URL / Utente /
// Password of an entry of his credentials file or configured on-demand resolver, by a reference (host, user name, email,
// holding/license name, or the words he used) plus optional env/fresh hints. The values never enter the model's context,
// a transcript or a log: the tool's result and the card's chat item carry only the entry's opaque id, group label, and
// optional non-secret prod/note flags; the renderer reads URL and user name, and the password on «Mostra», from main
// while the card is live (1 hour / 60 minutes, ephemeral in-memory map, never written to disk), and copies a field only
// on the user's click. Production entries are allowed on this user-only card (clearly badged PRODUZIONE), while
// fill_credential remains blocked on production. Mounted on the Orchestrator's own endpoint by appctl/tools.ts; tested
// by test/unit/appctl-credential-card.test.ts.
import type { ChatItem } from '../../shared/contract';
import { sysEn, type SysParams } from '../../shared/sys';
import type { CardMatch } from '../browser/logins';
import { ToolRefusal } from '../mcp/refusal';

interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean };
  run(a: Record<string, unknown>): Promise<string> | string;
}

export interface CredentialsCardDeps {
  /** the entry a reference names; on a hit the card goes live (BrowserService.credentialCardMatch) */
  match(ref: string, opts?: { env?: string; fresh?: boolean }): Promise<CardMatch> | CardMatch;
  /** the Orchestrator that calls (its own endpoint) */
  orchestratorId(): string | null;
  /** the card's item into that Orchestrator's transcript (ChatService.appNotice) */
  show(chatId: string, item: Extract<ChatItem, { kind: 'system' }>): void;
  now?: () => number;
}

export const CREDENTIALS_TOOL = 'app_show_credentials';

/** The card's chat item: entry id, group, and optional non-secret prod/note flags (sys.credentialCard), never a value. */
export function credentialCardItem(
  entryId: string,
  group: string,
  at: number,
  opts?: { prod?: boolean; note?: string },
): Extract<ChatItem, { kind: 'system' }> {
  const params: SysParams = {
    entryId,
    group,
    ...(opts?.prod ? { prod: true } : {}),
    ...(opts?.note ? { note: opts.note } : {}),
  };
  return { kind: 'system', id: `cred-${entryId}-${at.toString(36)}`, at, level: 'info', code: 'credentialCard', params, text: sysEn('credentialCard', params) };
}

export function credentialsCardTool(d: CredentialsCardDeps): Tool {
  return {
    name: CREDENTIALS_TOOL,
    description: 'Show the user a card with the URL, user name and password of an account from his credentials file or configured on-demand resolver (supports test, local, and production accounts; production cards show a PRODUZIONE badge), when he asks for credentials ("dammi le credenziali di test 3", "credenziali prod di ..."). ref = host, email/username, holding/license name, or his words; env = optional environment hint (e.g. "local", "local wt2", "test", "test 3", "test at", "prod", "prod at"); fresh = true to skip the static file and query the resolver directly. The app reads or resolves the values in main memory only and shows them to the user only, each with its own Copia, the password masked behind «Mostra»; the card closes by itself after 1 hour (never written to disk). You never get the values: never read the credentials file, never run the resolver script in shell, never write a URL, user name or password in chat. After it, answer in one short line at most (the card is the answer). On a refusal, pass the plain message or candidate list to the user without guessing.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'host, user name, email, holding/license name, or the words the user used (never a password)' },
        env: { type: 'string', description: 'optional explicit environment hint ("local", "local wt2", "test", "test 3", "test at", "prod", "prod at")' },
        fresh: { type: 'boolean', description: 'skip the static credentials file and query the configured credentialsResolver directly' },
      },
      required: ['ref'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    run: async a => {
      const ref = typeof a.ref === 'string' ? a.ref.slice(0, 200) : '';
      const env = typeof a.env === 'string' && a.env.trim() ? a.env.trim().slice(0, 100) : undefined;
      const fresh = a.fresh === true;
      const chatId = d.orchestratorId();
      if (!chatId) throw new ToolRefusal('Refused: only the open Orchestrator shows credentials to the user.');
      const m = await d.match(ref, { ...(env ? { env } : {}), ...(fresh ? { fresh: true } : {}) });
      if ('refusal' in m) throw new ToolRefusal(m.refusal);
      d.show(chatId, credentialCardItem(m.id, m.group, (d.now ?? Date.now)(), { ...(m.isProd ? { prod: true } : {}), ...(m.note ? { note: m.note } : {}) }));
      return `Shown to the user: the credentials card of «${m.group || 'entry'}»${m.isProd ? ' [PRODUZIONE]' : ''}${m.note ? ` (note: ${m.note})` : ''} (URL, user, password with Copia; it closes in 1 hour). You do not have the values and must not write them.`;
    },
  };
}
