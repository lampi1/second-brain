// Role cards of the Agenti catalogue: English labels; parity checked against the Italian source (agents-grid.it.ts).
import type { agentsGridIt } from './agents-grid.it';
export const agentsGridEn: typeof agentsGridIt = {
  'agentsGrid.runs': 'Ended', 'agentsGrid.open': 'Open', 'agentsGrid.cost': 'Cost',
  'agentsGrid.working': 'Working','agentsGrid.openProfile': 'Edit the role', 'agentsGrid.count': ({ n }) => n === 1 ? '1 role' : `${n} roles`,
  'agentsGrid.workingCount': ({ n }) => `${n} working`,
  'agentsGrid.trialCount': ({ n }) => `${n} on trial`,
  'agentsGrid.wins': ({ n }) => n === 1 ? '1 verified success' : `${n} verified successes`,
  'agentsGrid.success': 'Success',
  'agentsGrid.successFew': ({ n, min }: { n: number; min: number }) => `Too few verified outcomes: ${n} of ${min}`,
  'agentsGrid.successNote': ({ n, min }: { n: number; min: number }) => `verified: ${n} of ${min} needed`,
  'agentsGrid.successHelp': ({ min }: { min: number }) => `The share of ended jobs with a verified outcome, yours or an independent review's, that succeeded; a partial counts half. Below ${min} verified outcomes no percentage: only how many of ${min}. Different from Performance, which also weighs the Orchestrator's and reviewers' votes.`,
  'agentsGrid.costHelp': 'The median cost of an ended run: half the runs cost less, half more. Only runs whose engine reports a cost count.',
  'agentsGrid.medianTime': 'Time',
  'agentsGrid.medianTimeFull': 'Median execution time',
};
