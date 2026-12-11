// ask_user: the yes/no question for a chat whose engine's question tool may not reach the model (engines/registry.ts
// appAsks: OpenCode over ACP, whose own `question` tool exists only for its app/cli/desktop clients; Cursor, whose ACP
// sessions may not offer AskQuestion). On the chat's own
// MCP endpoint (the caller is the token's chat, never an argument), shown only to those chats (tool-visibility.ts):
// the question becomes the same Sì/No panel as AskUserQuestion / Cursor's AskQuestion, with the same brief gate (ADR
// 0135, 0150), and the user's answer comes back as the user's next message (chats/acp.ts askUser). A Strategist's
// answered questions count for its plan as on the other engines (manager-requests.ts withClarified). Used by wiring.ts.
import type { McpTool } from '../mcp/server';
import { callerOf } from '../mcp/caller';
import type { AppAsk } from './session';

import { MAX_OPTIONS, MAX_OPTION_CHARS, MAX_QUESTION_CHARS, MIN_OPTIONS } from '../../shared/yes-no';

/** What the tool needs from the chats (ChatManager). */
export interface AskChats { askUser(chatId: string, q: AppAsk): Promise<string | null> }

export const ASK_USER_SHOWN = 'Shown to the user as a decision panel. End your turn now: the answer arrives as the user\'s next message. Do not ask it again.';

export function askTools(chats: AskChats): McpTool[] {
  return [{
    name: 'ask_user',
    description: `Ask the user ONE decision as a panel (use it when your engine has no question tool available to you): ≤${MAX_QUESTION_CHARS} chars, either a simple Sì/No (with recommended "yes"|"no") or ${MIN_OPTIONS}-${MAX_OPTIONS} short options (labels ≤${MAX_OPTION_CHARS} chars, exactly one marked "(consigliato)", details in description). `
      + 'Before a Sì/No (or any visual approval) call show_ui with component "brief" and target "next-ask" (title, summary, props.why, props.ifYes, props.ifNo; what you did in props.done, evidence in props.checks, images, slides, files). '
      + 'The answer arrives as the user\'s next message: end your turn after calling it.',
    inputSchema: { type: 'object', required: ['question'], additionalProperties: false, properties: {
      question: { type: 'string', maxLength: 1000, description: `one short question in the user\'s language (≤${MAX_QUESTION_CHARS} chars), e.g. "Parto con la correzione?"` },
      recommended: { type: 'string', enum: ['yes', 'no'], description: 'for Sì/No: the answer you recommend (marked «(consigliato)»): the one that moves the task forward' },
      options: { type: 'array', minItems: MIN_OPTIONS, maxItems: MAX_OPTIONS, description: `optional: ${MIN_OPTIONS}-${MAX_OPTIONS} short options instead of Sì/No (exactly one marked "(consigliato)")`, items: {
        type: 'object', required: ['label'], additionalProperties: false, properties: {
          label: { type: 'string', maxLength: 100, description: `short option label (≤${MAX_OPTION_CHARS} chars, mark one "(consigliato)")` },
          description: { type: 'string', maxLength: 240, description: 'optional detail for this option' },
        },
      } },
      header: { type: 'string', maxLength: 30, description: 'optional: a 1-3 word label, e.g. "Correzione"' },
    } },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    run: async (a, ctx) => {
      const id = callerOf(ctx.params);
      const question = typeof a.question === 'string' ? a.question : '';
      const recommended = a.recommended === 'no' ? 'no' : 'yes';
      const header = typeof a.header === 'string' ? a.header : undefined;
      const rawOpts = Array.isArray(a.options) ? a.options.flatMap(o => {
        if (!o || typeof o !== 'object') return [];
        const l = typeof (o as Record<string, unknown>).label === 'string' ? (o as Record<string, unknown>).label as string : '';
        const d = typeof (o as Record<string, unknown>).description === 'string' ? (o as Record<string, unknown>).description as string : undefined;
        return l.trim() ? [{ label: l.trim(), ...(d?.trim() ? { description: d.trim() } : {}) }] : [];
      }) : undefined;
      const refused = await chats.askUser(id, { question, recommended, ...(rawOpts?.length ? { options: rawOpts } : {}), ...(header ? { header } : {}) });
      if (refused) throw new Error(refused);
      return ASK_USER_SHOWN;
    },
  }];
}
