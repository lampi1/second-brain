// Local setup preferences and resumable guide identity, never account credentials or permission grants. The setup keeps
// only its moment, the engines and the name and language answers (ADR 0279); the job questions of older setups (work,
// goals, tools, reply style, role, work areas) are dropped when read (ADR 0378). Used by main/wiring.ts and main/demo-wiring.ts; unit tests:
// test/unit/agent-setup.test.ts, src/modules/ai-first/ai-first.test.ts.
import path from 'node:path';
import type { SetupDraft, SetupState, SetupGuide, SetupProfile } from '../../shared/agents';
import { readLocal, writeLocal } from './local-store';

const blank = (): SetupDraft => ({ step: 0 });
export function checkSetup(value: unknown): SetupDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Preferenze non valide.');
  const v = value as Record<string, unknown>;
  if (v.engines !== undefined && (!Array.isArray(v.engines) || v.engines.length > 4 || !v.engines.every(id => typeof id === 'string' && ['claude', 'codex', 'cursor', 'opencode'].includes(id)))) throw new Error('Motori non validi.');
  let guide: SetupGuide | undefined;
  if (v.guide !== undefined) {
    if (!v.guide || typeof v.guide !== 'object' || Array.isArray(v.guide)) throw new Error('Guida non valida.');
    const g = v.guide as Record<string, unknown>;
    if (g.stage === 'fallback' || g.stage === 'choosing') guide = { stage: g.stage };
    else if (['connecting', 'guided'].includes(String(g.stage)) && ['claude', 'codex', 'cursor'].includes(String(g.engine)) && typeof g.chatId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(g.chatId)) guide = { stage: g.stage as 'connecting' | 'guided', engine: g.engine as 'claude' | 'codex' | 'cursor', chatId: g.chatId };
    // Retired engines must not make all saved setup preferences unreadable.
    else if (['connecting', 'guided'].includes(String(g.stage)) && ['kimi', 'gemini'].includes(String(g.engine))) guide = { stage: 'choosing' };
    else throw new Error('Guida non valida.');
  }
  let profile: SetupProfile | undefined;
  if (v.profile !== undefined) {
    if (!v.profile || typeof v.profile !== 'object' || Array.isArray(v.profile)) throw new Error('Preferenze non valide.');
    const p = v.profile as Record<string, unknown>, limits = { name: 80, language: 40 } as const;
    profile = {};
    for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
      if (p[key] === undefined) continue;
      if (typeof p[key] !== 'string' || (p[key] as string).length > limits[key]) throw new Error('Preferenze non valide.');
      profile[key] = p[key] as string;
    }
  }
  if (!Number.isInteger(v.step) || Number(v.step) < 0 || Number(v.step) > 20) throw new Error('Preferenze non valide.');
  return { step: Number(v.step), ...(v.engines ? { engines: [...new Set(v.engines as string[])] } : {}), ...(guide ? { guide } : {}), ...(profile ? { profile } : {}) };
}
/** Local preferences only. Never applies brain paths, engine trust, permissions or account changes. */
export class SetupService {
  private readonly file: string;
  private value: SetupState;
  private problem = false;
  constructor(userData: string, existing: boolean, private readonly now = Date.now, private readonly onCompleted?: () => void) {
    this.file = path.join(userData, 'setup.json');
    this.value = { version: 1, status: existing ? 'existing' : 'new', preferences: blank(), updatedAt: 0 };
    try {
      const raw = readLocal(this.file) as Partial<SetupState> | undefined;
      if (raw === undefined) return;
      if (raw?.version !== 1 || !['new', 'existing', 'draft', 'completed', 'skipped'].includes(String(raw.status)) || typeof raw.updatedAt !== 'number' || !Number.isFinite(raw.updatedAt)) throw new Error('Invalid setup');
      this.value = { version: 1, status: raw.status!, preferences: checkSetup(raw.preferences), updatedAt: raw.updatedAt };
    } catch { this.problem = true; }
  }
  get(): SetupState { return structuredClone(this.value); }
  save(preferences: unknown, status: 'draft' | 'completed' | 'skipped'): SetupState {
    if (this.problem) throw new Error('Le preferenze locali non sono leggibili. Il file originale è conservato.');
    if (!['draft', 'completed', 'skipped'].includes(status)) throw new Error('Stato setup non valido.');
    const next: SetupState = { version: 1, status, preferences: checkSetup(preferences), updatedAt: this.now() };
    writeLocal(this.file, next);
    const firstCompletion = this.value.status !== 'completed' && status === 'completed';
    this.value = next;
    if (firstCompletion) this.onCompleted?.();
    return this.get();
  }
}
