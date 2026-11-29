// The view preferences an agent may read and change for the user (app_config area "view", ADR 0149): density, the
// same field Settings → Aspetto and the palette change. No theme: the app is dark only (ADR 0366), so a "theme" field
// is refused like any unknown one; nor a work profile (removed, ADR 0378).
// Main reads them through window.__sbView (lib/app-map.ts) and changes them with ui:command 'prefs' (actions.ts):
// only these fields with valid values; anything else is ignored. Used by actions.ts and lib/app-map.ts.
import { setPrefs, ui, type Density } from '../store/ui';

export interface ViewPrefs { density: Density; orchestratorOpen: boolean }

export function viewPrefs(): ViewPrefs {
  const p = ui.get().prefs;
  return { density: p.density, orchestratorOpen: p.orchestratorOpen };
}

/** The patch as JSON text (ui:command 'prefs', or window.__sbSetView from main): every field it holds must be density
 *  with a valid value, else nothing changes; the answer says which and what the view is now. */
export function setViewPrefs(json: string): { ok: boolean; error?: string; view: ViewPrefs } {
  let v: Record<string, unknown>;
  try { v = JSON.parse(json) as Record<string, unknown>; } catch { return { ok: false, error: 'not JSON', view: viewPrefs() }; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'not an object', view: viewPrefs() };
  const bad = Object.keys(v).find(k => !(k === 'density' && (v.density === 'comfortable' || v.density === 'compact')));
  if (bad) return { ok: false, error: `${bad}: not a valid field or value`, view: viewPrefs() };
  if (v.density) setPrefs({ density: v.density as Density });
  return { ok: true, view: viewPrefs() };
}
/** ui:command 'prefs': the same, its answer dropped. */
export function applyViewPrefs(json: string): void { setViewPrefs(json); }
