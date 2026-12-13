// Record each complete, human interview answer before truncating display text for the Plan panel and handoff.
import { createHash } from 'node:crypto';
import { reservedText } from '../../shared/away';
import { CLARIFIED_MAX, CLARIFIED_TEXT_MAX, interviewNeedsPC, stopsQuestions, type Clarified, type StrategyPlan } from '../../shared/strategy';
import { closeAnswered } from '../../shared/plan-doubts';
import { yesNoOf } from '../../shared/yes-no';

export function withClarified(plan: StrategyPlan, qs: { question: string; header?: string }[], answers: Record<string, string | string[]>, panelPcOnly = false): StrategyPlan {
  if (!qs.length) return plan;
  const clip = (s: string) => s.length > CLARIFIED_TEXT_MAX ? s.slice(0, CLARIFIED_TEXT_MAX - 1) + '…' : s;
  let cur = plan;
  let changed = false;
  for (const item of qs) {
    const question = item.question.replace(/\s+/g, ' ').trim();
    if (!question) continue;
    const raw = answers[item.question], value = Array.isArray(raw) ? raw.join(', ') : raw;
    if (typeof value !== 'string' || !value.trim()) continue;
    const text = value.replace(/\s+/g, ' ').trim();
    const reserved = panelPcOnly || reservedText(question) || reservedText(text);
    const restriction = reserved || interviewNeedsPC(cur) ? { pcOnly: true as const } : {};
    if (stopsQuestions(text)) return { ...cur, ...restriction, enough: true };
    const answer = yesNoOf(text) ? text.replace(/\s*\((consigliat[oa]|recommended|empfohlen)\)\s*/i, '').trim() : text;
    const q = clip(question), a = clip(answer);
    const line: Clarified = { q, a, ...(q !== question ? { questionHash: createHash('sha256').update(question).digest('hex') } : {}),
      ...(reserved || q.endsWith('…') || a.endsWith('…') ? { pcOnly: reserved } : {}) };
    const same = cur.clarified.findIndex(entry => entry.q === q && entry.questionHash === line.questionHash);
    // a doubt asked with its own words is closed by this answer (ADR 0344)
    const closed = cur.doubts ? { doubts: closeAnswered(cur.doubts, question, answer) } : {};
    cur = same >= 0
      ? { ...cur, ...restriction, ...closed, clarified: cur.clarified.map((c, i) => i === same ? line : c) }
      : { ...cur, ...restriction, ...closed, asked: (cur.asked ?? cur.clarified.length) + 1, clarified: [...cur.clarified, line].slice(-CLARIFIED_MAX) };
    changed = true;
  }
  return changed ? cur : plan;
}
