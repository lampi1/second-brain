// Run provenance chips for ChatTile.
import type { AgentRun } from '@shared/agents';
import { useAgents } from '../store/agents';
import { t } from '../i18n';
import '../styles/run-surface.css';

export function RunChips({ run }: { run: AgentRun }) {
  const { catalog } = useAgents();
  const profile = catalog?.profiles.find(p => p.id === run.agentId);
  return <span className="run-chips" data-testid="run-chips">
    <span className="th-badge" title={t('runs.version')}>v{run.version}</span>
    {run.startedBy === 'orchestrator' && <span className="th-badge" title={t('runs.auto')}>auto</span>}
    {profile?.trial?.version === run.version && <span className="th-badge">{t('studio.trial')}</span>}
  </span>;
}
