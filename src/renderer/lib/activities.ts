// The pure side of the «Attività pianificate» page (ADR 0374): Orchestrator prompt builders for creating and editing
// activities, the run's summary line «letti · tenuti · proposte · costo», and the tone of a run's status. No React, no
// clock, no bridge: unit-tested (test/unit/activities-page.test.ts). Used by brain/pages/Activities.tsx.
import { ACTIVITY_SOURCE_NAME, type ActivityRun, type ActivityRunStatus, type ActivityView } from '@shared/activities';
import { formatCost } from './format';
import { t } from '../i18n';

/** Draft prompt placed into the Orchestrator composer (not sent) to create a new scheduled activity. */
export function newActivityPrompt(): string {
  return t('activities.promptNew');
}

/** Draft prompt placed into the Orchestrator composer (not sent) to modify an existing scheduled activity. */
export function editActivityPrompt(a: Pick<ActivityView, 'name' | 'source' | 'scheduleText'>): string {
  return t('activities.promptEdit', {
    name: a.name,
    source: ACTIVITY_SOURCE_NAME[a.source],
    schedule: a.scheduleText,
  });
}

/** «letti 12 · tenuti 3 · proposte 1 · 0,02 $» */
export function runLine(r: Pick<ActivityRun, 'read' | 'kept' | 'proposals' | 'costUsd'>): string {
  return t('activities.runLine', { read: r.read, kept: r.kept, proposals: r.proposals, cost: r.costUsd === null || r.costUsd === 0 ? t('activities.costNone') : formatCost(r.costUsd) });
}

export type RunTone = 'good' | 'warn' | 'bad' | 'neutral' | 'blue';
export const STATUS_TONE: Record<ActivityRunStatus, RunTone> = { idle: 'neutral', quiet: 'neutral', proposed: 'good', capped: 'warn', error: 'bad' };
