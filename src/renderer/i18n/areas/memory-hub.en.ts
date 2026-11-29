// English UI texts of the Memoria hub (ADR 0122): the same keys as memory-hub.it.ts (typed by it), spread into en.ts.
import type { memoryHubIt } from './memory-hub.it';
type N = { n: number };
export const memoryHubEn: typeof memoryHubIt = {
  'mh.eyebrow': 'The brain, right now',
  'mh.lead': 'The journal, the artifacts, the skills with all their files and the maintenance proposals to decide. It updates itself while the agents work.',
  'mh.pulseLabel': 'Live counters',
  'mh.pulse.proposals': 'Proposals to decide', 'mh.pulse.proposalsHelp': 'The proposals waiting for your yes or no: they open in Proposals.',
  'mh.pulse.working': 'Agents at work', 'mh.pulse.workingHelp': 'The open work chats running right now (the Orchestrator left out).',
  'mh.pulse.waiting': 'Waiting for you', 'mh.pulse.waitingHelp': 'The chats stopped on an answer of yours: a question or a permission.',
  'mh.pulse.changes': 'Changes in 24 hours', 'mh.pulse.changesHelp': 'What the brain changed in the last 24 hours (skills, rules, memory, roles, scripts), undone ones left out: the details are in the Log.',

  'mh.activity': 'Latest changes',
  'mh.activityEmpty': 'No change yet: they show up here as soon as the maintenance or you change something.',
  'mh.ago.now': 'now', 'mh.ago.min': (p: N) => `${p.n} min ago`, 'mh.ago.hours': (p: N) => (p.n === 1 ? '1 hour ago' : `${p.n} hours ago`), 'mh.ago.days': (p: N) => (p.n === 1 ? 'yesterday' : `${p.n} days ago`),
  'mh.tabsLabel': 'Memory sections',
  'mh.tab.proposte': 'Proposals', 'mh.tab.skill': 'Skills', 'mh.tab.file': 'Journal',
  'mh.badge': (p: N) => (p.n === 1 ? '1 proposal to decide' : `${p.n} proposals to decide`),
  'mb.lead': (p: N) => `${p.n === 1 ? 'One document' : `${p.n} documents`} of the memory outside skills: what you are doing now, the journal day by day, the AI’s errors and the notes. Search all of it, open what you need.`,
  'mb.lead0': 'The memory outside skills: what you are doing now, the journal, the AI’s errors and the notes.',
  'mb.search': 'Search the journal, errors, notes…', 'mb.searchLabel': 'Search the memory', 'mb.clear': 'Clear the search',
  'mb.shelfLabel': 'What to show', 'mb.shelf.all': 'All', 'mb.shelf.diary': 'Journal', 'mb.shelf.errors': 'Errors', 'mb.shelf.notes': 'Notes',
  'mb.kind.now': 'Now', 'mb.kind.journal': 'Journal', 'mb.kind.ideas': 'Ideas', 'mb.kind.errors': 'Errors', 'mb.kind.knowledge': 'Note', 'mb.kind.shared': 'Shared', 'mb.kind.agent': 'Old memory',
  'mb.title.now': 'Now', 'mb.title.ideas': 'Ideas', 'mb.title.errors': 'The AI’s errors',
  'mb.group.Clienti': 'Customers', 'mb.group.Ambienti': 'Environments', 'mb.group.Persone': 'People', 'mb.group.Riferimenti': 'References',
  'mb.omitted': (p: N) => `${p.n} older journal days not shown: the viewer opens them`,
  'mb.count': (p: { shown: number; n: number }) => (p.shown === p.n ? (p.n === 1 ? '1 document' : `${p.n} documents`) : `${p.shown} of ${p.n} documents`),
  'mb.matches': (p: N) => (p.n === 1 ? '1 line found' : `${p.n} lines found`),
  'mb.empty': 'Nothing yet: now.md, the journal, ideas.md and ai-errors.md appear on first use and will show here.',
  'mb.emptySearch': 'Nothing matches the search.',
  'mb.open': 'Open in the viewer', 'mb.truncated': 'The file is long: here is its first part, the viewer opens it whole.',
  'mb.noBrain': 'Choose the brain folder first.', 'mb.loadError': 'The memory did not load:',
};
