// Catalogue overview strings for English users; parity checked against the Italian source.
import type { catalogIt } from './catalog.it';
export const catalogEn: typeof catalogIt = {
  'runs.version': 'Version pinned at launch',
  'runs.auto': 'Started by the Orchestrator',
  'catalog.title': 'Agents',
  'catalog.intro': 'Every piece of work goes to one of these roles: the Orchestrator delegates it, and a role may delegate in turn to visible chats under its own. You can change their instructions, engine, model, tools and skills; “Restore default” goes back to the original.',
  'catalog.subtitle': 'The roles of your team, what they do and the observed results.',
  'catalog.runs': 'Ended runs',
  'catalog.success': 'Verified success',
  'catalog.cost': 'Median cost / run', 'catalog.last': 'Last observed start', 'catalog.unknown': 'Unavailable',
  'catalog.samples': ({ n, total }) => `${n} of ${total} runs`,
  'catalog.note': 'Statistics cover known versions. Success counts only verified outcomes; the last start covers available chats. Missing data does not mean zero.',
  'catalog.costs': 'Costs', 'catalog.costPerWin': 'Cost / verified success',
  'catalog.costsRuns': ({ n }) => n === 1 ? '1 ended run' : `${n} ended runs`,
  'catalog.costsNone': 'No ended run yet: costs show from the first.',
  'catalog.costsWhy.noWins': 'Cost per success: no verified success yet.',
  'catalog.costsWhy.noTotal': 'Cost per success: the total of the oldest runs is missing; it shows with the next ones.',
  'catalog.costsWhy.partial': ({ n, total }) => `Cost per success: the cost is known for only ${n} of ${total} runs.`,
  'catalog.costsHelp': 'Median cost: half of the ended runs cost less, among those with a known cost. Cost per verified success: the cost of every ended run divided by the verified successful ones. At API list prices: with a subscription it is not what you pay.',
  'catalog.metricsError': 'Statistics unavailable. Please retry.', 
  // the built-in roles' purpose (name, purpose and character always come from the role: lib/role-text.ts)
  'catalog.purpose.orchestrator': 'Coordinates the work: manages plans, delegates to the right roles and keeps you posted on where things stand.',
  'catalog.purpose.strategist': 'Breaks large goals into multi-step plans and hands the parts to the right roles.',
  'catalog.purpose.scout': 'Finds and checks facts: code, logs, the web and pages, without changing anything.',
  'catalog.purpose.artisan': 'Makes the changes: code, files, documents, brain notes and message drafts with your approval.',
  'catalog.purpose.sentinel': 'Verifies: runs tests and checks, or judges the result from the evidence when there is nothing to run, and says what passes and what does not.',
};
