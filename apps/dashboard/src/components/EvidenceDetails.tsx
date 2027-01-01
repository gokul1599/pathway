import type { DimensionEvidenceResolution, ReasonKind } from '@/lib/readiness-evidence';
import { classifyScoringReason } from '@/lib/readiness-evidence';
import { EvidenceItem } from './EvidenceItem';

function reasonClasses(kind: ReasonKind): string {
  switch (kind) {
    case 'positive':
      return 'border-l-2 border-emerald-500 bg-emerald-50/50 text-emerald-950';
    case 'deduction':
      return 'border-l-2 border-rose-500 bg-rose-50/60 text-rose-950';
    case 'missing':
      return 'border-l-2 border-slate-300 bg-slate-50 text-slate-700';
    case 'info':
    default:
      return 'border-l-2 border-blue-400 bg-blue-50/40 text-slate-800';
  }
}

export function EvidenceDetails({
  reasons,
  resolution,
  isIncomplete,
}: {
  reasons: readonly string[];
  resolution: DimensionEvidenceResolution;
  isIncomplete: boolean;
}) {
  return (
    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
      {isIncomplete && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
          Scan was incomplete or truncated — missing signals below mean &ldquo;not detected in scanned scope&rdquo;, not proof of absence.
        </p>
      )}

      {reasons.length > 0 && (
        <div>
          <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Scoring breakdown
          </h4>
          <ul className="space-y-1 text-xs">
            {reasons.map((reason, idx) => {
              const kind = classifyScoringReason(reason);
              return (
                <li
                  key={idx}
                  className={`rounded-r px-2.5 py-1 font-mono ${reasonClasses(kind)}`}
                >
                  {reason}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {resolution.items.length > 0 && (
        <div>
          <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Supporting evidence
          </h4>
          <ul className="space-y-1.5">
            {resolution.items.map((item) => (
              <EvidenceItem key={item.id} item={item} />
            ))}
          </ul>
        </div>
      )}

      {resolution.recommendation && (
        <p className="rounded-md border border-blue-100 bg-blue-50/50 px-2.5 py-1.5 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">Next improvement: </span>
          {resolution.recommendation}
        </p>
      )}
    </div>
  );
}
