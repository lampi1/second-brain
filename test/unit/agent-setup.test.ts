// The first-run setup without implicit connections or provider calls: the setup ⇄ me.md mapping (name and chat
// language only, ADR 0378) and the local validation of the saved answers.
import { SETUP_ENGINES } from '../../src/renderer/lib/setup-wizard';
import { expect, it } from 'vitest';
import type { OwnerProfile } from '@shared/profile';
import { answerPatch, answerProblems, emptySetup, knownName, profileDraft, wizardLocked, wizardProfile } from '../../src/renderer/lib/agent-setup';
import { checkSetup } from '../../src/main/agents/setup';
it('keeps engine preferences resumable without accepting arbitrary engines or trust flags', () => {
  expect(checkSetup({ ...emptySetup(), engines: ['codex', 'cursor', 'codex'], trusted: true })).toMatchObject({ engines: ['codex', 'cursor'] });
  expect(checkSetup({ ...emptySetup(), engines: [] }).engines).toEqual([]);
  // every engine the setup looks for can be saved, OpenCode included (ADR 0279): a refused draft would lock the modal
  expect(checkSetup({ ...emptySetup(), engines: [...SETUP_ENGINES] }).engines).toEqual(['claude', 'codex', 'cursor', 'opencode']);
  expect(checkSetup({ ...emptySetup(), engines: ['claude'], trusted: true })).not.toHaveProperty('trusted');
  expect(() => checkSetup({ ...emptySetup(), engines: ['unknown'] })).toThrow();
  expect(() => checkSetup({ ...emptySetup(), engines: [['codex']] })).toThrow();
});
it('starts an offline setup that asks nothing about the person\'s job', () => {
  expect(emptySetup()).toEqual({ step: 0 });
});

// The setup ⇄ me.md mapping (lib/agent-setup.ts): prefill, nothing asked twice, only real answers written.
const owner = (patch: Partial<OwnerProfile> = {}): OwnerProfile => ({ name: 'Tu', language: 'italiano', mainWork: [], replyStyle: 'template style', rules: [], locked: [], revision: 'r', updatedAt: 0, growth: { journalDays: 0, lastJournal: null }, path: 'me.md', ...patch });
it('shows me.md where the owner gave no answer in this run, a placeholder name as empty', () => {
  expect(profileDraft(emptySetup(), owner())).toEqual({ name: '', language: 'italiano' });
  expect(profileDraft(emptySetup(), owner({ name: 'Giulia', mainWork: ['a'] }))).toEqual({ name: 'Giulia', language: 'italiano' });
  // an answer given wins; a field not answered follows me.md as it is now (an edit in Settings meanwhile shows up)
  expect(profileDraft({ ...emptySetup(), profile: { name: 'Anna' } }, owner({ language: 'English' }))).toEqual({ name: 'Anna', language: 'English' });
  expect(profileDraft(emptySetup(), null)).toEqual({ name: '', language: '' });
  expect(knownName(owner())).toBe(false); expect(knownName(owner({ name: 'Giulia' }))).toBe(true);
  expect(answerPatch({ ...emptySetup(), profile: { language: 'en' } }, { name: 'x'.repeat(300) })).toEqual({ language: 'en', name: 'x'.repeat(80) });
});
it('writes only the answers given that add something, never a known name or a locked field', () => {
  const draft = { ...emptySetup(), profile: { name: ' Giulia ', language: 'English' } };
  expect(wizardProfile(draft, owner())).toEqual({ name: 'Giulia', language: 'English' });
  expect(wizardProfile(draft, owner({ name: 'Anna' }))).toEqual({ language: 'English' });
  expect(wizardProfile(draft, owner({ locked: ['name', 'language'] }))).toEqual({});
  expect(wizardProfile({ ...emptySetup(), profile: { language: 'italiano' } }, owner())).toEqual({});
  // nothing answered in this run writes nothing, whatever me.md holds now
  expect(wizardProfile(emptySetup(), owner({ mainWork: ['a'] }))).toEqual({});
});
it('flags the answers main would refuse and leaves them out of the save', () => {
  const draft = { ...emptySetup(), profile: { name: 'gi_ulia', language: 'it in chat' } };
  expect(Object.keys(answerProblems(draft, owner())).sort()).toEqual(['language', 'name']);
  expect(wizardProfile(draft, owner())).toEqual({});
  expect(answerProblems({ ...emptySetup(), profile: { name: 'Giulia' } }, owner())).toEqual({});
  // an answer the setup can no longer write (name now known, field locked) never blocks it
  expect(answerProblems(draft, owner({ name: 'Mario', locked: ['language'] }))).toEqual({});
});
it('shows read-only the me.md fields it could only keep by cutting them', () => {
  expect([...wizardLocked(owner({ language: 'l'.repeat(41), locked: ['name'] }))].sort()).toEqual(['language', 'name']);
  expect(wizardLocked(owner()).size).toBe(0);
  expect(profileDraft({ ...emptySetup(), profile: { language: 'en' } }, owner({ language: 'Deutsch', locked: ['language'] }))).toMatchObject({ language: 'Deutsch' });
});
it('keeps the setup answers in the local setup, drops the job questions of older setups and refuses malformed ones', () => {
  const profile = { name: 'Giulia', language: 'italiano' };
  expect(checkSetup({ ...emptySetup(), profile }).profile).toEqual(profile);
  expect(checkSetup(emptySetup())).not.toHaveProperty('profile');
  // a setup.json saved before ADR 0378: its role, work areas, reply style, work, goals and tools are not kept
  const old = checkSetup({ step: 1, work: 'employee', goals: 'meetings', tools: 'jira', style: 'concise', profile: { name: 'Giulia', role: 'pm', areas: 'a', style: 'concise' } });
  expect(old).toEqual({ step: 1, profile: { name: 'Giulia' } });
  for (const bad of [null, [], { name: 1 }, { name: 'x'.repeat(81) }, { language: 'x'.repeat(41) }])
    expect(() => checkSetup({ ...emptySetup(), profile: bad }), JSON.stringify(bad)).toThrow();
});
