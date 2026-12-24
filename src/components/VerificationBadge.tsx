import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { VERIFICATION_META } from '../lib/formatters';
import type { Lang, VerificationStatus } from '../types';

interface VerificationBadgeProps {
  status: VerificationStatus;
  variant?: 'inline' | 'panel';
  lang?: Lang;
}

export function VerificationBadge({
  status,
  variant = 'inline',
  lang = 'ar',
}: VerificationBadgeProps) {
  const meta = VERIFICATION_META[status];
  const label = lang === 'en' ? meta.labelEn : meta.labelAr;

  const Icon =
    status === 'OFFICIAL'
      ? ShieldCheck
      : status === 'UNCONFIRMED'
        ? AlertTriangle
        : ShieldAlert;

  if (variant === 'panel') {
    return (
      <div
        className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg border ${meta.surfaceClass}`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${meta.textClass}`} aria-hidden="true" />
        <span className={`font-display text-xs font-semibold tracking-wider whitespace-nowrap ${meta.textClass}`}>
          {meta.code}
        </span>
        <span className="text-slate-500" aria-hidden="true">
          ·
        </span>
        <span className="text-xs font-semibold text-slate-100 whitespace-nowrap">
          {label}
        </span>
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${meta.textClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="font-display tracking-wide">{meta.code}</span>
      <span className="text-slate-500" aria-hidden="true">
        ·
      </span>
      <span>{label}</span>
    </span>
  );
}
