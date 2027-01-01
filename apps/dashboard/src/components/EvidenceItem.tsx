import type { EvidenceClassification, EvidenceState, ResolvedEvidenceItem } from '@/lib/readiness-evidence';
import { formatEvidenceStateLabel } from '@/lib/readiness-evidence';

function stateBadgeClasses(state: EvidenceState): string {
  switch (state) {
    case 'detected':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'warning':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'scan-incomplete':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'insufficient':
    case 'unavailable':
    case 'not-detected':
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

function classificationClasses(classification: EvidenceClassification): string {
  switch (classification) {
    case 'DIRECT':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    case 'INFERRED':
      return 'border-indigo-200 bg-indigo-50 text-indigo-800';
    case 'HEURISTIC':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'UNKNOWN':
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

export function EvidenceItem({ item }: { item: ResolvedEvidenceItem }) {
  return (
    <li className="rounded-md border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-slate-900">{item.label}</span>
        <span
          className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${stateBadgeClasses(item.state)}`}
        >
          {formatEvidenceStateLabel(item.state)}
        </span>
        {item.classification && (
          <span
            className={`inline-flex items-center rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${classificationClasses(item.classification)}`}
          >
            {item.classification}
          </span>
        )}
        {item.confidence && (
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
            {item.confidence} confidence
          </span>
        )}
      </div>
      <p className="mt-1 leading-relaxed text-slate-700">{item.explanation}</p>
      {item.sourcePath && (
        <p className="mt-1 truncate font-mono text-[11px] text-slate-600" title={item.sourcePath}>
          Source:{' '}
          {item.sourceUrl ? (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-slate-300 underline-offset-2 hover:text-blue-700"
            >
              {item.sourcePath}
            </a>
          ) : (
            <span>{item.sourcePath}</span>
          )}
        </p>
      )}
    </li>
  );
}
