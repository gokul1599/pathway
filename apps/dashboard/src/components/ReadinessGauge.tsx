'use client';

interface ReadinessGaugeProps {
  score: number;
  maxScore: number;
}

function getScoreTone(percentage: number): { stroke: string; badge: string; label: string } {
  if (percentage >= 80) {
    return {
      stroke: 'stroke-emerald-600',
      badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      label: 'Strong documentation signals',
    };
  }
  if (percentage >= 50) {
    return {
      stroke: 'stroke-amber-500',
      badge: 'border-amber-200 bg-amber-50 text-amber-900',
      label: 'Moderate onboarding signals',
    };
  }
  return {
    stroke: 'stroke-rose-600',
    badge: 'border-rose-200 bg-rose-50 text-rose-800',
    label: 'Limited onboarding signals',
  };
}

export function ReadinessGauge({ score, maxScore }: ReadinessGaugeProps) {
  const safeMax = maxScore > 0 ? maxScore : 100;
  const clamped = Math.max(0, Math.min(score, safeMax));
  const percentage = Math.round((clamped / safeMax) * 100);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / safeMax);
  const tone = getScoreTone(percentage);

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="relative h-36 w-36"
        role="img"
        aria-label={`Onboarding readiness score ${clamped} out of ${safeMax}. ${tone.label}.`}
      >
        <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            strokeWidth="10"
            className="stroke-slate-200"
          />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={tone.stroke}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-semibold tracking-tight text-slate-900">{clamped}</span>
          <span className="text-xs font-medium text-slate-500">out of {safeMax}</span>
        </div>
      </div>
      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone.badge}`}>
        {tone.label}
      </span>
    </div>
  );
}
