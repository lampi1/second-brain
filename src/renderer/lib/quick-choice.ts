// The buttons a closed question shows on its own row in the Orchestrator (ADR 0382, Group Q point 5: «2-4 opzioni brevi
// invece del solo Sì/No, più sempre una risposta libera»): a yes/no question keeps Sì / No; a short choice (one question,
// 2-4 short labels, one «(consigliato)», shared/yes-no.ts choiceShape: the same limits the rule and the gate use) shows
// one button per option, the recommended one first in colour. Anything else (several questions, multi-select, a
// question the gate let through after its retries) stays a plain row that opens the full card. The free answer is the
// full card's «Scrivi una risposta…» (RequestPanel.tsx), one click away. Pure; used by QuestionsWindow.tsx (AskRow) and
// OrchAskCard.tsx (QuestionCard); pinned by test/unit/quick-choice.test.ts.
import type { Question } from '@shared/contract';
import { bareLabel, choiceShape, isYesNo, marked, yesNoOf } from '@shared/yes-no';

export interface QuickOption {
  /** the engine's own label: what the answer sends back */
  label: string;
  /** what the button says: the label without its «(consigliato)» mark */
  text: string;
  recommended: boolean;
}

export interface QuickChoice { question: string; yesNo: boolean; options: QuickOption[] }

/** The row's buttons for this question, or null when it needs the full card. */
export function quickChoice(qs: readonly Question[] | undefined): QuickChoice | null {
  if (qs?.length !== 1) return null;
  const q = qs[0]!;
  if (q.multiSelect) return null;
  if (isYesNo(q)) {
    const yes = q.options.find(o => yesNoOf(o.label) === 'yes')!, no = q.options.find(o => yesNoOf(o.label) === 'no')!;
    return { question: q.question, yesNo: true, options: [yes, no].map(o => ({ label: o.label, text: bareLabel(o.label), recommended: marked(o.label) })) };
  }
  if (!choiceShape([q])) return null;
  return { question: q.question, yesNo: false, options: q.options.map(o => ({ label: o.label, text: bareLabel(o.label), recommended: marked(o.label) })) };
}
