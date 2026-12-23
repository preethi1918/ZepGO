import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, ChevronRight, LifeBuoy, Zap, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import type { ActionRecommendation } from '../../types';

interface ActionRecommendationWidgetProps {
  recommendation: ActionRecommendation;
}

export const ActionRecommendationWidget: React.FC<ActionRecommendationWidgetProps> = ({ recommendation }) => {
  const navigate = useNavigate();

  const getActionTarget = () => {
    switch (recommendation.type) {
      case 'VIEW_BACKUP_CHARGER':
        return { label: 'View Backup Charger', path: '/backup-charger', icon: ShieldCheck };
      case 'CHARGE_AT_RECOMMENDED_CHARGER':
        return { label: 'Find Nearby Chargers', path: '/chargers', icon: Zap };
      case 'EMERGENCY_ASSISTANCE':
        return { label: 'Emergency Assistance', path: '/assistance', icon: LifeBuoy };
      default:
        return { label: 'View Route Result', path: '/route-result', icon: ChevronRight };
    }
  };

  const action = getActionTarget();
  const Icon = action.icon;

  const isCritical =
    recommendation.type === 'EMERGENCY_ASSISTANCE' || recommendation.type === 'FIND_SAFER_ROUTE';
  const isWarning = recommendation.type === 'VIEW_BACKUP_CHARGER' || recommendation.type === 'CHARGE_AT_RECOMMENDED_CHARGER';

  return (
    <Card
      variant="solid"
      className={`p-5 space-y-3 border ${
        isCritical
          ? 'border-[#EF4444]/50 bg-[#EF4444]/10'
          : isWarning
            ? 'border-[#F59E0B]/50 bg-[#F59E0B]/10'
            : 'border-[#22C55E]/40 bg-[#22C55E]/10'
      }`}
    >
      <div className="flex items-center justify-between border-b border-[#233653] pb-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#22D3EE]" />
          <span>Action Recommendation Engine</span>
        </span>
        <Badge variant={recommendation.badgeVariant}>{recommendation.type.replace(/_/g, ' ')}</Badge>
      </div>

      <div className="space-y-1">
        <h4 className="text-base font-bold text-[#F8FAFC] flex items-center gap-2">
          {recommendation.type === 'NO_ACTION_REQUIRED' ? (
            <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
          ) : (
            <AlertTriangle className={`w-4 h-4 ${isCritical ? 'text-[#EF4444]' : 'text-[#F59E0B]'}`} />
          )}
          <span>{recommendation.title}</span>
        </h4>
        <p className="text-xs text-[#94A3B8] leading-relaxed">{recommendation.description}</p>
      </div>

      <div className="pt-2">
        <Button
          variant={recommendation.type === 'EMERGENCY_ASSISTANCE' ? 'danger' : 'primary'}
          size="sm"
          onClick={() => navigate(action.path)}
          rightIcon={<Icon className="w-4 h-4" />}
        >
          {action.label}
        </Button>
      </div>
    </Card>
  );
};
