// The plans button (ADR 0359; Ctrl+Shift+S): sits on the top bar and Orchestrator header, shows a live badge of
// plans needing attention (to approve, waiting on user, active open doubts) with a breakdown tooltip and opens the plans page.
import { openPlans } from '../actions';
import { planAttentionBreakdown } from '../lib/plans';
import { usePlans } from '../store/plans';
import { IconTicket } from './Icons';
import { IconButton } from './ui';
import { t } from '../i18n';

export function PlansButton({ testid = 'plans-btn', size = 16 }: { testid?: string; size?: number }) {
  const { rows } = usePlans();
  const breakdown = planAttentionBreakdown(rows);
  const attention = breakdown.total;
  const parts = [
    breakdown.toApprove > 0 && t('plans.attention.toApprove', { n: breakdown.toApprove }),
    breakdown.waiting > 0 && t('plans.attention.waiting', { n: breakdown.waiting }),
    breakdown.doubts > 0 && t('plans.attention.doubts', { n: breakdown.doubts }),
  ].filter((x): x is string => Boolean(x));
  const label = attention > 0 ? t('plans.attentionTip', { n: attention, detail: parts.join(', ') }) : t('plans.title');
  return (
    <IconButton
      label={label}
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
