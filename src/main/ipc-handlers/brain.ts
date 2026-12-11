// IPC handlers, Brain: the Brain pages (brainmodel, queries), memory and learning review, Proposte, the
// maintenance, the morning block, comparisons, skills. Registered by src/main/index.ts with every other group (Handlers
// in ipc.ts keeps the set complete); each channel's shape is in src/shared/contract/*.ts.
import type { HandlerContext, HandlersOf } from './context';

/** the plans' actions: the id and the text checked, the service says what a map allows now */
const jobId = (a: { id?: unknown } | undefined): string => String(a?.id ?? '').slice(0, 40);

export function brainHandlers({ s, emitter, research, requireReviewRoot, search, proposals }: HandlerContext): HandlersOf<'plans' | 'brain' | 'brainmodel' | 'queries' | 'memory' | 'learning' | 'proposals' | 'maintenance' | 'morning' | 'compare' | 'learn' | 'skills'> {
  const jobs = () => { if (!s.plans) throw new Error('Qui i piani non ci sono.'); return s.plans; };
  return {
    // the plans (ADR 0342): one per Strategist job or idea; the app keeps them, the user decides here
    'plans:list': a => s.plans?.list({ ...(a?.archived === true ? { archived: true } : {}), ...(a?.trash === true ? { trash: true } : {}), ...(typeof a?.query === 'string' ? { query: a.query.slice(0, 200) } : {}) }) ?? [],
    'plans:view': a => s.plans?.view(jobId(a), typeof a?.version === 'number' ? a.version : undefined) ?? null,
    'plans:idea': a => jobs().idea(a),
    'plans:approve': a => jobs().act(jobId(a), 'approve', { at: a?.at }),
    'plans:keep': a => jobs().act(jobId(a), 'keep', { at: a?.at }),
    'plans:start': a => jobs().act(jobId(a), 'start'),
    'plans:stop': a => jobs().act(jobId(a), 'stop'),
    'plans:resume': a => jobs().act(jobId(a), 'resume', { ...(typeof a?.cwd === 'string' ? { cwd: a.cwd } : {}) }),
    'plans:replan': a => jobs().act(jobId(a), 'replan', { text: typeof a?.text === 'string' ? a.text : '' }),
    'plans:archive': a => jobs().act(jobId(a), 'archive'),
    'plans:reopen': a => jobs().act(jobId(a), 'reopen'),
    'plans:seen': a => jobs().act(jobId(a), 'seen'),
    'plans:delete': a => jobs().act(jobId(a), 'delete'),
    'plans:restore': a => jobs().act(jobId(a), 'restore'),
    'plans:change': a => jobs().change(jobId(a), a.change as never, 'user'),
    'plans:merge': a => jobs().merge(jobId(a), String(a?.other ?? '').slice(0, 40), 'user'),
    'plans:split': a => jobs().split(jobId(a), Array.isArray(a?.numbers) ? a.numbers.map(Number) : [], String(a?.title ?? '').slice(0, 160), 'user'),
    // «Elimina per sempre»: only the user's own click, only from the trash
    'plans:forget': a => { jobs().forgetForever(jobId(a)); },
    'brain:share': () => s.agentPacks.share(),
    // the Brain pages (ADR 0077): read, the maintenance button, an undo, a skill toggle; Classificatori read-only
    'brainmodel:state': () => s.brainModel.stateAsync(),
    'memory:reviewList': a => s.memoryReview?.list(undefined, a?.asOf) ?? [],
    'memory:docs': () => s.brainModel.memoryDocs(),
    'memory:retract': async a => { requireReviewRoot(a.expectedRoot); if (!s.memoryReview) throw new Error('Memory review unavailable.'); try { return await s.memoryReview.retract(a.id, a.reason); } finally { await search.invalidateBrain(); } },
    'memory:delete': async a => { requireReviewRoot(a.expectedRoot); if (!s.memoryReview) throw new Error('Memory review unavailable.'); try { return await s.memoryReview.delete(a.id); } finally { await search.invalidateBrain(); } },
    'learning:state': () => s.learningReview?.state() ?? { datasets: [], replays: [], candidates: [], replayAvailable: false },
    'learning:evidence': a => { requireReviewRoot(a.expectedRoot); if (!s.learningReview) throw new Error('Learning evidence unavailable.'); return s.learningReview.evidence(a.runId); },
    'learning:import': a => { requireReviewRoot(a.expectedRoot); if (!s.learningReview) throw new Error('Learning review unavailable.'); return s.learningReview.import(a.dataset); },
    'learning:replay': a => { requireReviewRoot(a.expectedRoot); if (!s.learningReview) throw new Error('Replay unavailable.'); return s.learningReview.replay(a.datasetId, a.split, a.candidateName); },
    'learning:saveCandidate': a => { requireReviewRoot(a.expectedRoot); if (!s.learningReview) throw new Error('Candidate review unavailable.'); return s.learningReview.saveCandidate(a.name, a.text, a.expectedDigest); },
    'learning:promote': a => { requireReviewRoot(a.expectedRoot); if (!s.learningReview) throw new Error('Candidate promotion unavailable.'); const result = s.learningReview.promote(a.name, a.expectedDigest, a.replayId, a.exampleRunId); emitter.emit('brainmodel:changed', undefined); return result; },
    'learning:compare': a => { if (!s.learningReview) throw new Error('Replay comparison unavailable.'); return s.learningReview.compare(a.beforeId, a.afterId); },
    // Memoria → Proposte (ADR 0123): one list of what waits for the user; each decision runs its source's own handler
    'proposals:list': () => proposals().list(),
    'proposals:count': () => proposals().count(),
    'proposals:decide': a => proposals().decide(a),
    'proposals:shown': a => proposals().shown(a?.id),
    'proposals:undoAuto': a => proposals().undoAuto(a),
    'brainmodel:maintain': a => s.brainModel.maintain(a?.job),
    // the one-click maintenance (ADR 0132, 0153): the free cleanup, then the invisible research; its cards in Proposte
    'maintenance:run': () => research().runAll(),
    'maintenance:status': () => research().status(),
    'maintenance:stop': () => research().stop(),
    'maintenance:overview': () => research().overview(),
    'brainmodel:rollback': a => s.brainModel.rollback(String(a?.id ?? '')),
    // the brain's saved queries (ADR 0124); a delete is a ChangeLog entry, undone with brainmodel:rollback
    'queries:list': () => s.queries?.list() ?? { root: null, dir: 'queries', queries: [] },
    'queries:get': a => { if (!s.queries) throw new Error('Queries unavailable.'); return s.queries.get(String(a?.id ?? '')); },
    'queries:delete': a => { if (!s.queries) throw new Error('Queries unavailable.'); const r = s.queries.delete(String(a?.id ?? '')); emitter.emit('brainmodel:changed', undefined); emitter.emit('queries:changed', undefined); return r; },
    'brainmodel:noise': a => { if (typeof a?.key !== 'string' || !a.key || a.key.length > 1000 || typeof a?.known !== 'boolean') throw new Error('Invalid log group'); return s.brainModel.noise(a.key, a.known); },
    'brainmodel:link': a => { if (typeof a?.skill !== 'string' || typeof a?.agentId !== 'string' || typeof a?.on !== 'boolean') throw new Error('Invalid skill link'); return s.brainModel.link(a.skill, a.agentId, a.on); },
    // the morning block (ADR 0102): the renderer's presence, Ctrl+J's fallback, the user's Esc / Ok
    'morning:brief': a => s.morning ? s.morning.handle(a) : { history: false, show: false, brief: null },
    // daily opening card (ADR 0386, #503): once-per-day due items from brain.json
    'brain:dailyOpening': a => s.dailyOpening ? s.dailyOpening.handle(a) : { configured: false, show: false, card: null },
    'brain:api': a => s.brain.api(a?.path),
    'learn:act': a => s.brain.learnAct(a),
    'skills:list': () => s.skills.list(),
    'skills:read': a => s.skills.read(String(a?.id ?? '')),
    'skills:save': a => s.skills.save(a),
    'skills:delete': a => s.skills.remove(String(a?.id ?? '')),
    // the skill library (ADR 0241): the Memoria «Skill» tab; every write is a change-log entry with its Undo
    'skills:library': () => s.skillLibrary.state(),
    'skills:file': a => s.skillLibrary.read(String(a?.skill ?? ''), String(a?.path ?? 'SKILL.md')),
    'skills:write': a => s.skillLibrary.write(a, { who: 'tu, dalla pagina Skill', page: true }),
    'skills:remove': async a => { const r = await s.skillLibrary.remove(String(a?.skill ?? ''), { who: 'tu, dalla pagina Skill', page: true }); return r.ok ? { ok: true, changeId: r.changeId } : { ok: false, error: r.error }; },
    'skills:history': a => s.skillLibrary.history(String(a?.skill ?? ''), { page: true }),
    'skills:undo': a => s.skillLibrary.undo(String(a?.skill ?? ''), String(a?.changeId ?? ''), { page: true }),
    'skills:assign': a => s.skillLibrary.assign({ kind: a?.kind === 'query' ? 'query' : 'script', name: String(a?.name ?? ''), skill: String(a?.skill ?? '') }),
    'skills:roles': a => s.skillLibrary.setRoles(String(a?.skill ?? ''), Array.isArray(a?.roles) ? a.roles.filter((r): r is string => typeof r === 'string') : []),
  };
}
