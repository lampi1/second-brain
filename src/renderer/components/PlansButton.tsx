// The plans button (ADR 0359; Ctrl+Shift+S): sits on the top bar and Orchestrator header, shows a live badge of
// plans needing attention (to approve, open doubts, waiting on user, unseen finished) and opens the plans page.
import { openPlans } from '../actions';
import { planAttentionCount } from '../lib/plans';
import { usePlans } from '../store/plans';
import { IconTicket } from './Icons';
import { IconButton } from './ui';
import { t } from '../i18n';

export function PlansButton({ testid = 'plans-btn', size = 16 }: { testid?: string; size?: number }) {
  const { rows } = usePlans();
  const attention = planAttentionCount(rows);
  return (
    <IconButton
      label={attention > 0 ? t('plans.attentionTip', { n: attention }) : t('plans.title')}
      shortcut="Ctrl+Shift+S"
      className={`plans-btn${attention > 0 ? ' has-attention' : ''}`}
      data-attention={attention > 0 ? 'true' : undefined}
      onClick={() => openPlans()}
      testid={testid}
    >
      <IconTicket size={size} />
      {attention > 0 && <span className="plans-btn-badge" data-testid={`${testid}-badge`}>{attention}</span>}
    </IconButton>
  );
}
