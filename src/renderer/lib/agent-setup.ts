// The first-run setup ⇄ me.md mapping, offline (no permissions, no remote calls): the setup asks only the name and the
// chat language (ADR 0279, ADR 0378); what the owner already told the brain is prefilled, never asked again, and on
// confirm only the answers that add something are written (a locked field is never touched).
import type { SetupDraft, SetupProfile } from '@shared/agents';
import type { OwnerProfile, ProfileFields } from '@shared/profile';
import { PROFILE_FORBIDDEN, PROFILE_LIMITS, PROFILE_PLACEHOLDERS } from '@shared/profile';
import { t } from '../i18n';

/** the owner's name is already known: the setup shows it instead of asking */
export const knownName = (current: OwnerProfile | null) => !!current && !!current.name && !(PROFILE_PLACEHOLDERS.name as readonly string[]).includes(current.name);
export type SetupAnswers = Required<SetupProfile>;
const FIELDS = ['name', 'language'] as const;
/** the answers given in this run that confirm may still write: a known name or a read-only field is left out */
function writable(draft: SetupDraft, current: OwnerProfile | null): SetupProfile {
  const all = draft.profile ?? {}, locked = wizardLocked(current);
  return { name: knownName(current) || locked.has('name') ? undefined : all.name, language: locked.has('language') ? undefined : all.language };
}
/** what the setup shows: the answers given in this run, else what me.md says now (a placeholder name counts as empty);
 * a known name or a read-only field always shows me.md, since confirm would not write the answer */
export function profileDraft(draft: SetupDraft, current: OwnerProfile | null): SetupAnswers {
  const p = writable(draft, current);
  return { name: p.name ?? (knownName(current) ? current!.name : ''), language: p.language ?? current?.language ?? '' };
}
/** records an answer the owner gave, within the limits a saved draft accepts */
export function answerPatch(draft: SetupDraft, patch: Partial<SetupProfile>): SetupProfile {
  const out: SetupProfile = { ...draft.profile, ...patch };
  for (const key of FIELDS) if (out[key] !== undefined) out[key] = out[key]!.slice(0, PROFILE_LIMITS[key]);
  return out;
}
/** fields the setup shows read-only: locked by main, or longer in me.md than the setup could keep without cutting */
export function wizardLocked(current: OwnerProfile | null): Set<string> {
  const out = new Set<string>(current?.locked ?? []);
  if (current) for (const key of FIELDS) if (current[key].length > PROFILE_LIMITS[key]) out.add(key);
  return out;
}
/** why an answer the setup can still write can't go into me.md as typed (main refuses it the same way): one message
 * per field */
export function answerProblems(draft: SetupDraft, current: OwnerProfile | null): Partial<Record<'name' | 'language', string>> {
  const p = writable(draft, current), out: Partial<Record<'name' | 'language', string>> = {};
  if (p.name && PROFILE_FORBIDDEN.name.test(p.name)) out.name = t('appText.agentSetup.name');
  if (p.language && PROFILE_FORBIDDEN.language.test(p.language)) out.language = t('appText.agentSetup.language');
  return out;
}
/** the me.md fields to save on confirm: only answers given in this run, changed, unlocked and valid */
export function wizardProfile(draft: SetupDraft, current: OwnerProfile): Partial<ProfileFields> {
  const out: Partial<ProfileFields> = {}, p = writable(draft, current), problems = answerProblems(draft, current);
  for (const key of FIELDS) { const v = p[key]?.trim(); if (v && v !== current[key] && !problems[key]) out[key] = v; }
  return out;
}
export const emptySetup = (): SetupDraft => ({ step: 0 });
