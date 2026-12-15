// "?" explanations spread across the app: English labels; parity checked against the Italian source (explain.it.ts).
import type { explainIt } from './explain.it';
export const explainEn: typeof explainIt = {
  'explain.orch.title': 'What the Orchestrator is',
  'explain.orch.p1': 'The chat that coordinates the work: it understands what you ask, splits it into tasks, starts the right agents from the catalog and answers their mail. You can have more than one.',
  'explain.orch.p2': 'The state beside its name: "listening" is ready for you, "working" is replying or coordinating, "waiting for you" has a question for you, "queued" means your message goes out when the turn ends.',
  'explain.orch.p3': '"Details and collaborators" shows its profile and who works for it: the number counts the collaborators (child chats and sub-agents) working for it now.',
  'explain.strip.title': 'How to read a strip',
  'explain.strip.p1': 'Model and cost: the chat\'s model and what it spent so far, the sum of its turns. "≈" means an estimate (a turn still running, or Cursor\'s cost ledger); "cost n/a" that the engine does not report it.',
  'explain.strip.p2': '"work N min": the time the agent actually worked, without waiting for you, permissions or the queue. Then the folder it works in.',
  'explain.strip.p3': 'The counter on the right: how much text the chat holds (thousands of tokens, "~" when estimated); the bar is the share of the model\'s window already used. Near full, Claude summarises the conversation by itself.',
  'explain.strip.p4': '"v2" is the role version it runs, "auto" means the Orchestrator started it.',
  'explain.toasts.title': 'Urgent or normal',
  'explain.toasts.p1': 'Urgent: a chat waiting for you, a question for you, a sign-in to redo, a chat that ended with an error, the budget used up. Normal: other news too, such as a finished run. Windows notifications show only while the app is not in front, and news arriving together becomes one notification.',
  'explain.stall.title': 'When a child chat is "stalled"',
  'explain.stall.p1': 'A child chat that is working (not waiting for you, its result not delivered yet) and produces nothing for these minutes, no text, no tools, no state change, counts as stalled.',
  'explain.stall.p2': 'Its parent sees it when it checks its children (agent_children: "stalled" with the silent minutes) and can nudge it with a message or close it. The app never closes it by itself.',
  'explain.skills.title': 'What a skill is',
  'explain.skills.p1': 'A skill is how a job is done, written once (a package: SKILL.md plus scripts, references and files) and loaded by an agent only when needed. Roles are who works, skills are how.',
  'explain.skills.p2': 'The Roles tab says which roles load it at every start; the Orchestrator has them all and "/name" calls it in any chat. Every change, yours, the Orchestrator’s or the maintenance’s, goes to History with "Undo".',
  'explain.team.title': 'What these numbers say',
  'explain.team.p1': '"Working": roles with at least one chat open now. "On trial": roles with a new version on trial, compared with the previous one before keeping it.',
  'explain.team.p2': 'On each card: ended runs, time, success (verified outcomes only) and median cost; the "?" beside each gives the exact formula.',
};
