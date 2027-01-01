'use client';

import { useState } from 'react';
import type {
  DashboardFinding,
  DashboardReadinessDimension,
  DashboardScanReport,
} from '@/types/dashboard';
import { CopyButton } from './CopyButton';
import { EvidenceDetails } from './EvidenceDetails';
import { ReadinessGauge } from './ReadinessGauge';
import {
  buildGitHubSourceUrl,
  formatCommandProvenanceMeta,
  formatFrameworkEvidenceType,
  isReportIncomplete,
  resolveDimensionEvidence,
} from '@/lib/readiness-evidence';
import type { DashboardCommandEvidence } from '@/types/dashboard';

interface ReportViewProps {
  report: DashboardScanReport;
  onRescan: (url: string, ref?: string) => void;
  onNewScan: () => void;
  isScanning: boolean;
}

const LANGUAGE_COLORS = [
  'bg-blue-600',
  'bg-slate-700',
  'bg-emerald-600',
  'bg-amber-500',
  'bg-indigo-600',
  'bg-rose-500',
  'bg-cyan-600',
];

function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Not available';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusPillClasses(status: DashboardReadinessDimension['status']): string {
  switch (status) {
    case 'complete':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'partial':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'needs-attention':
      return 'border-rose-200 bg-rose-50 text-rose-800';
    case 'missing':
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

function severityClasses(severity: DashboardFinding['severity']): string {
  switch (severity) {
    case 'error':
      return 'border-rose-200 bg-rose-50 text-rose-800';
    case 'warning':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'info':
    default:
      return 'border-blue-200 bg-blue-50 text-blue-800';
  }
}

function CommandRow({ label, command }: { label: string; command: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="min-w-0 flex-1">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">
          {label}
        </span>
        <code className="block truncate font-mono text-sm text-slate-900" title={command}>
          {command}
        </code>
      </div>
      <CopyButton value={command} ariaLabel={`Copy ${label} command`} />
    </div>
  );
}

function SectionCard({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="mb-4 border-b border-slate-100 pb-3">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

const RUBRIC_DIMENSIONS_SUMMARY = [
  { name: 'README quality and completeness', points: 20, desc: 'Presence, title/summary, and setup/test commands in root README.' },
  { name: 'Setup instruction clarity', points: 20, desc: 'Unambiguous install command, runtime hint, and .env.example template.' },
  { name: 'Setup evidence consistency', points: 20, desc: 'Static verification of README commands and local links against manifests.' },
  { name: 'Test discoverability', points: 15, desc: 'Discoverable test files/directories and a documented test command.' },
  { name: 'Contribution guidance', points: 15, desc: 'CONTRIBUTING guide, LICENSE, CODE_OF_CONDUCT, and issue/PR templates.' },
  { name: 'Development documentation', points: 10, desc: 'CI workflows and supporting developer/security documentation.' },
] as const;

function CommandProvenance({
  report,
  command,
}: {
  report: DashboardScanReport;
  command: DashboardCommandEvidence;
}) {
  const sourceUrl = buildGitHubSourceUrl(report, command.source);
  return (
    <div className="space-y-0.5 pl-1 text-[11px] text-slate-600">
      <p>
        <span className="font-semibold text-slate-700">{formatCommandProvenanceMeta(command)}</span>
        {' · '}
        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono underline decoration-slate-300 underline-offset-2 hover:text-blue-700"
          >
            {command.source}
          </a>
        ) : (
          <span className="font-mono">{command.source}</span>
        )}
      </p>
      {command.explanation && <p className="text-slate-500">{command.explanation}</p>}
    </div>
  );
}

export function ReportView({ report, onRescan, onNewScan, isScanning }: ReportViewProps) {
  const [expandedDimensions, setExpandedDimensions] = useState<Set<string>>(new Set());
  const [showRubric, setShowRubric] = useState(false);
  const [showInfoFindings, setShowInfoFindings] = useState(false);

  const repoMeta = report.metadata.repository;
  const structure = report.metadata.structure;
  const languages = report.metadata.languages;
  const dependencies = report.metadata.dependencies;
  const docs = report.metadata.docs;
  const readme = report.metadata.readme;
  const setup = report.metadata.setup;
  const contribution = report.metadata.contribution;
  const onboarding = report.metadata.onboarding;
  const source = report.source;

  const repoUrl = source?.repositoryUrl ?? repoMeta?.htmlUrl ?? report.rootPath;
  const repoName = repoMeta?.fullName ?? repoUrl.replace(/^https?:\/\/github\.com\//, '');
  const isComplete = source?.complete ?? !report.truncated;
  const reportJson = JSON.stringify(report, null, 2);

  const errorFindings = report.findings.filter((f) => f.severity === 'error');
  const warningFindings = report.findings.filter((f) => f.severity === 'warning');
  const infoFindings = report.findings.filter((f) => f.severity === 'info');

  function toggleDimension(id: string) {
    setExpandedDimensions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleDownloadJson() {
    const blob = new Blob([reportJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeFileName = repoName.replace(/[^a-zA-Z0-9._-]+/g, '-');
    link.href = url;
    link.download = `pathway-report-${safeFileName}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const docChecklist = docs
    ? [
        { label: 'README', present: docs.readme, optional: false },
        { label: 'LICENSE', present: docs.license, optional: true },
        { label: 'CONTRIBUTING', present: docs.contributing, optional: true },
        { label: 'CODE_OF_CONDUCT', present: docs.codeOfConduct, optional: true },
        { label: 'SECURITY', present: docs.security, optional: true },
        { label: 'Tests', present: docs.tests, optional: false },
        { label: 'CI workflows', present: docs.ciWorkflows, optional: true },
        { label: '.env.example', present: docs.envExample, optional: true },
      ]
    : [];

  return (
    <div className="space-y-6">
      {!isComplete && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <p className="font-semibold">Partial scan — results may be incomplete</p>
          <p className="mt-1 text-amber-900">
            Pathway stopped early or used bounded fallback traversal. See{' '}
            <a href="#completeness" className="underline hover:text-amber-950">
              Scan completeness and limitations
            </a>{' '}
            for details.
          </p>
        </div>
      )}

      {/* Action toolbar + section nav */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Report sections" className="flex flex-wrap gap-1.5 text-xs font-medium">
          {[
            ['overview', 'Overview'],
            ['readiness', 'Readiness'],
            ['stack', 'Tech stack'],
            ['setup', 'Setup'],
            ['docs', 'Docs'],
            ['findings', 'Findings'],
            ['roadmap', 'Roadmap'],
            ['completeness', 'Completeness'],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-md px-2.5 py-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <CopyButton value={reportJson} label="Copy JSON" ariaLabel="Copy JSON report" />
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
          >
            Download JSON
          </button>
          <button
            type="button"
            onClick={() => onRescan(repoUrl, source?.requestedRef)}
            disabled={isScanning}
            className="inline-flex items-center rounded-md border border-blue-700 bg-blue-700 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isScanning ? 'Scanning...' : 'Rescan'}
          </button>
          <button
            type="button"
            onClick={onNewScan}
            className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            New scan
          </button>
        </div>
      </div>

      {/* Section 1: Repository Overview */}
      <SectionCard
        id="overview"
        title="Repository overview"
        subtitle="Static metadata retrieved via GitHub REST API (read-only, no clone)."
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-semibold tracking-tight text-slate-900">{repoName}</h3>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                  isComplete
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {isComplete ? 'Complete scan' : 'Partial scan'}
              </span>
              {repoMeta?.visibility && (
                <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {repoMeta.visibility}
                </span>
              )}
              {repoMeta?.archived && (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                  archived
                </span>
              )}
            </div>
            {repoMeta?.description && (
              <p className="max-w-3xl text-sm text-slate-600">{repoMeta.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
              <a
                href={repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-blue-700 hover:underline"
              >
                Open on GitHub
              </a>
              <CopyButton value={repoUrl} label="Copy URL" ariaLabel="Copy repository URL" />
              {source?.resolvedCommitSha && (
                <CopyButton
                  value={source.resolvedCommitSha}
                  label={`SHA ${source.resolvedCommitSha.slice(0, 7)}`}
                  ariaLabel="Copy resolved commit SHA"
                />
              )}
            </div>
          </div>

          <dl className="grid shrink-0 grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Files</dt>
              <dd className="font-semibold text-slate-900">{report.stats.filesScanned}</dd>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Directories</dt>
              <dd className="font-semibold text-slate-900">{report.stats.directoriesScanned}</dd>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Duration</dt>
              <dd className="font-semibold text-slate-900">{report.stats.durationMs} ms</dd>
            </div>
          </dl>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs text-slate-500">Default branch</dt>
            <dd className="font-mono text-slate-900">{source?.defaultBranch ?? 'Not available'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Requested ref</dt>
            <dd className="font-mono text-slate-900">{source?.requestedRef ?? 'Default branch'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Last updated</dt>
            <dd className="text-slate-900">{formatDate(repoMeta?.updatedAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Layout patterns</dt>
            <dd className="text-slate-900">
              {structure && structure.patterns.length > 0
                ? structure.patterns.join(', ')
                : 'None detected'}
            </dd>
          </div>
        </dl>
      </SectionCard>

      {/* Section 2: Onboarding Readiness */}
      <SectionCard
        id="readiness"
        title="Onboarding readiness"
        subtitle={
          onboarding
            ? `Rule-based rubric v${onboarding.readiness.rubricVersion} — deterministic static evidence scoring.`
            : 'Readiness metadata not available.'
        }
      >
        {onboarding ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]">
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50 p-4">
              <ReadinessGauge
                score={onboarding.readiness.score}
                maxScore={onboarding.readiness.maxScore}
              />
              <p className="mt-3 text-center text-xs leading-relaxed text-slate-600">
                {onboarding.readiness.disclaimer}
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowRubric((prev) => !prev)}
                  aria-expanded={showRubric}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-slate-50"
                >
                  How Pathway calculates readiness
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedDimensions(new Set(onboarding.readiness.dimensions.map((d) => d.id)))
                    }
                    aria-label="Expand all readiness dimensions"
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Expand all
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedDimensions(new Set())}
                    aria-label="Collapse all readiness dimensions"
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Collapse all
                  </button>
                </div>
              </div>
              {showRubric && (
                <div className="rounded-lg border border-blue-100 bg-blue-50/40 p-3 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">
                    Deterministic rubric v{onboarding.readiness.rubricVersion} (100 points total)
                  </p>
                  <p className="mt-1 text-slate-600">
                    Each score summarizes static repository evidence only — Pathway never executes repository code or scripts.
                  </p>
                  <dl className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {RUBRIC_DIMENSIONS_SUMMARY.map((item) => (
                      <div key={item.name} className="rounded border border-blue-100/80 bg-white/80 px-2.5 py-1.5">
                        <dt className="flex items-center justify-between gap-2 font-medium text-slate-900">
                          <span>{item.name}</span>
                          <span className="font-mono text-[11px] text-slate-600">{item.points} pts</span>
                        </dt>
                        <dd className="mt-0.5 text-[11px] text-slate-600">{item.desc}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              {onboarding.readiness.dimensions.map((dim) => {
                const expanded = expandedDimensions.has(dim.id);
                const pct = dim.maxScore > 0 ? Math.round((dim.score / dim.maxScore) * 100) : 0;
                return (
                  <div key={dim.id} className="rounded-lg border border-slate-200 p-3">
                    <button
                      type="button"
                      onClick={() => toggleDimension(dim.id)}
                      aria-expanded={expanded}
                      className="flex w-full items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">{dim.name}</span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(dim.status)}`}
                          >
                            {dim.status}
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="font-mono text-sm font-semibold text-slate-900">
                          {dim.score}/{dim.maxScore}
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          {expanded ? 'Hide' : 'Details'}
                        </span>
                      </div>
                    </button>
                    {expanded && (
                      <EvidenceDetails
                        reasons={dim.reasons}
                        resolution={resolveDimensionEvidence(dim.id, report)}
                        isIncomplete={isReportIncomplete(report)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600">No readiness assessment was returned.</p>
        )}
      </SectionCard>

      {/* Section 3: Technology Stack */}
      <SectionCard
        id="stack"
        title="Technology stack"
        subtitle="Languages counted from discovered file extensions; frameworks are static metadata indicators."
      >
        {languages && languages.languages.length > 0 ? (
          <div className="space-y-4">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              {languages.languages.slice(0, 7).map((lang, idx) => (
                <div
                  key={lang.language}
                  className={LANGUAGE_COLORS[idx % LANGUAGE_COLORS.length]}
                  style={{ width: `${Math.max(lang.percentage, 1)}%` }}
                  title={`${lang.language}: ${lang.percentage}%`}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {languages.languages.map((lang, idx) => (
                <div
                  key={lang.language}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
                >
                  <span className="flex items-center gap-2 font-medium text-slate-800">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${LANGUAGE_COLORS[idx % LANGUAGE_COLORS.length]}`}
                      aria-hidden="true"
                    />
                    {lang.language}
                  </span>
                  <span className="font-mono text-xs text-slate-600">
                    {lang.fileCount} ({lang.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600">No recognized language files detected.</p>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Framework indicators
            </h3>
            {languages && languages.frameworks.length > 0 ? (
              <ul className="mt-1.5 space-y-1.5 text-sm text-slate-800">
                {languages.frameworks.map((framework, idx) => {
                  const sourceUrl = buildGitHubSourceUrl(report, framework.source);
                  return (
                    <li
                      key={`${framework.name}-${framework.source}-${idx}`}
                      className="rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{framework.name}</span>
                        <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {formatFrameworkEvidenceType(framework)}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                        {sourceUrl ? (
                          <a
                            href={sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline decoration-slate-300 underline-offset-2 hover:text-blue-700"
                          >
                            {framework.source}
                          </a>
                        ) : (
                          <span>{framework.source}</span>
                        )}
                        {framework.evidence ? ` — ${framework.evidence}` : ''}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-800">No framework evidence detected</p>
            )}
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Build-system indicators
            </h3>
            <p className="mt-1 text-sm text-slate-800">
              {languages && languages.buildSystemLocations && languages.buildSystemLocations.length > 0
                ? languages.buildSystemLocations.map((loc) => `${loc.name} (${loc.path})`).join(', ')
                : languages && languages.buildSystemIndicators.length > 0
                  ? languages.buildSystemIndicators.join(', ')
                  : 'None detected'}
            </p>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Package managers
            </h3>
            <p className="mt-1 text-sm text-slate-800">
              {dependencies && dependencies.packageManagers.length > 0
                ? dependencies.packageManagers.join(', ')
                : 'Not detected'}
            </p>
          </div>
        </div>
      </SectionCard>

      {/* Section 4: Dependencies and Setup */}
      <SectionCard
        id="setup"
        title="Dependencies and setup"
        subtitle="Commands are inferred from static repository evidence — Pathway never executes them."
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">Setup commands (with provenance)</h3>
            {setup?.installCommand && (() => {
              const cmd = setup.commands?.find((c) => c.kind === 'install');
              return (
                <div className="space-y-1">
                  <CommandRow label="Install" command={setup.installCommand} />
                  {cmd && <CommandProvenance report={report} command={cmd} />}
                </div>
              );
            })()}
            {setup?.devCommand && (() => {
              const cmd = setup.commands?.find((c) => c.kind === 'dev');
              return (
                <div className="space-y-1">
                  <CommandRow label="Development / Start" command={setup.devCommand} />
                  {cmd && <CommandProvenance report={report} command={cmd} />}
                </div>
              );
            })()}
            {setup?.buildCommand && (() => {
              const cmd = setup.commands?.find((c) => c.kind === 'build');
              return (
                <div className="space-y-1">
                  <CommandRow label="Build" command={setup.buildCommand} />
                  {cmd && <CommandProvenance report={report} command={cmd} />}
                </div>
              );
            })()}
            {setup?.testCommand && (() => {
              const cmd = setup.commands?.find((c) => c.kind === 'test');
              return (
                <div className="space-y-1">
                  <CommandRow label="Test" command={setup.testCommand} />
                  {cmd && <CommandProvenance report={report} command={cmd} />}
                </div>
              );
            })()}
            {!setup?.installCommand &&
              !setup?.devCommand &&
              !setup?.buildCommand &&
              !setup?.testCommand && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  {setup?.ambiguousPackageManagers
                    ? 'Multiple JavaScript package manager indicators detected — install command omitted to avoid guessing.'
                    : 'No unambiguous setup commands could be derived from metadata.'}
                </p>
              )}
          </div>

          <dl className="space-y-3 text-sm">
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Runtime requirements</dt>
              <dd className="mt-0.5 text-slate-900">
                {setup && setup.runtimes.length > 0
                  ? setup.runtimes
                      .map((r) => (r.versionHint ? `${r.name} (${r.versionHint})` : r.name))
                      .join(', ')
                  : 'Not specified in allowlisted metadata'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Manifests & lockfiles</dt>
              <dd className="mt-0.5 font-mono text-xs text-slate-900">
                {[...(dependencies?.manifests ?? []), ...(dependencies?.lockfiles ?? [])].join(', ') ||
                  'None detected'}
              </dd>
            </div>
            {dependencies && dependencies.parsedManifests.length > 0 && (
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Dependency counts</dt>
                <dd className="mt-1 space-y-1 text-xs text-slate-800">
                  {dependencies.parsedManifests.map((m) => (
                    <div key={m.path} className="space-y-0.5 font-mono">
                      <div>
                        {m.path}:{' '}
                        {m.parseError
                          ? `parse error (${m.parseError})`
                          : [
                              `${m.dependencyCount} runtime`,
                              m.optionalDependencyCount !== undefined && m.optionalDependencyCount > 0
                                ? `${m.optionalDependencyCount} optional`
                                : null,
                              m.devDependencyCount > 0 ? `${m.devDependencyCount} dev` : null,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                      </div>
                      {m.dependencyGroups && Object.keys(m.dependencyGroups).length > 0 && (
                        <div className="text-[11px] text-slate-600">
                          groups: {Object.entries(m.dependencyGroups).map(([g, list]) => `${g} (${list.length})`).join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </dd>
              </div>
            )}
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Environment template (.env.example)</dt>
              <dd className="mt-0.5 text-slate-900">
                {docs?.envExample ? 'Present (contents never read)' : 'Not detected'}
              </dd>
            </div>
          </dl>
        </div>
      </SectionCard>

      {/* Section 5: Documentation Analysis */}
      <SectionCard
        id="docs"
        title="Documentation analysis"
        subtitle="Presence checks for onboarding essentials and static README verification summary."
      >
        {docChecklist.length > 0 ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {docChecklist.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <span className="font-medium text-slate-800">{item.label}</span>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    item.present
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : item.optional
                        ? 'border-slate-200 bg-slate-100 text-slate-700'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  {item.present ? 'Present' : item.optional ? 'Optional' : 'Missing'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-600">Documentation checklist not available.</p>
        )}

        {readme && readme.found && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="font-medium text-slate-900">
              README: <span className="font-mono">{readme.path}</span>
              {readme.title ? ` — ${readme.title}` : ''}
            </p>
            {readme.description && <p className="mt-1 text-slate-600">{readme.description}</p>}
            {readme.checks.length > 0 && (
              <p className="mt-2 text-xs text-slate-600">
                Static checks:{' '}
                {readme.checks.filter((c) => c.status === 'verified').length} verified,{' '}
                {readme.checks.filter((c) => c.status === 'warning').length} warning,{' '}
                {readme.checks.filter((c) => c.status === 'unverified').length} unverified.
              </p>
            )}
          </div>
        )}
      </SectionCard>

      {/* Section 6: Findings and Recommendations */}
      <SectionCard
        id="findings"
        title="Findings and recommendations"
        subtitle={`${errorFindings.length} error, ${warningFindings.length} warning, ${infoFindings.length} informational finding(s), and ${report.warnings.length} scan-level warning(s).`}
      >
        <div className="space-y-3">
          {[...errorFindings, ...warningFindings].length > 0 ? (
            [...errorFindings, ...warningFindings].map((finding) => (
              <div key={finding.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase ${severityClasses(finding.severity)}`}
                  >
                    {finding.severity}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{finding.category}</span>
                  {finding.relativePath && (
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                      {finding.relativePath}
                    </code>
                  )}
                </div>
                <p className="mt-1.5 text-sm font-medium text-slate-900">{finding.title}</p>
                <p className="mt-0.5 text-sm text-slate-600">{finding.message}</p>
                {finding.recommendation && (
                  <p className="mt-1 text-xs font-medium text-slate-700">
                    Recommendation: {finding.recommendation}
                  </p>
                )}
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-600">No error or warning findings were emitted.</p>
          )}

          {infoFindings.length > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowInfoFindings((prev) => !prev)}
                aria-expanded={showInfoFindings}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                {showInfoFindings
                  ? `Hide ${infoFindings.length} informational finding(s)`
                  : `Show ${infoFindings.length} informational finding(s)`}
              </button>
              {showInfoFindings && (
                <div className="mt-2 space-y-2">
                  {infoFindings.map((finding) => (
                    <div key={finding.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
                      <p className="font-medium text-slate-900">{finding.title}</p>
                      <p className="mt-0.5 text-slate-600">{finding.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {report.warnings.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Scan-level warnings
              </h3>
              <ul className="mt-2 space-y-1 text-xs text-slate-700">
                {report.warnings.slice(0, 20).map((w, idx) => (
                  <li key={`${w.code}-${idx}`} className="font-mono">
                    [{w.code}] {w.relativePath}: {w.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Section 7: Beginner Roadmap */}
      <SectionCard
        id="roadmap"
        title="Beginner roadmap"
        subtitle="Deterministic, evidence-based exploration path generated from repository findings."
      >
        {onboarding && onboarding.roadmap.length > 0 ? (
          <ol className="space-y-3">
            {onboarding.roadmap.map((step) => (
              <li
                key={step.step}
                className="flex gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                  {step.step}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{step.title}</span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        step.available
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {step.available ? 'Available' : 'Not detected'}
                    </span>
                    {step.evidence && (
                      <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                        {step.evidence}
                      </code>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-slate-600">No roadmap steps were returned.</p>
        )}

        {contribution && contribution.missingOptional.length > 0 && (
          <p className="mt-4 text-xs text-slate-500">
            Optional community files not detected: {contribution.missingOptional.join(', ')}.
          </p>
        )}
      </SectionCard>

      {/* Section 8: Scan Completeness and Limitations */}
      <SectionCard
        id="completeness"
        title="Scan completeness and limitations"
        subtitle="Transparency into API usage, fallback traversal, and static-analysis boundaries."
      >
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">Completeness</dt>
            <dd className="font-semibold text-slate-900">{isComplete ? 'Complete' : 'Partial'}</dd>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">API requests</dt>
            <dd className="font-semibold text-slate-900">{source?.requestsMade ?? 'N/A'}</dd>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">Rate limit left</dt>
            <dd className="font-semibold text-slate-900">
              {source?.rateLimitRemaining !== undefined ? source.rateLimitRemaining : 'N/A'}
            </dd>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">Metadata files read</dt>
            <dd className="font-semibold text-slate-900">
              {source?.metadataFilesRetrieved !== undefined ? source.metadataFilesRetrieved : 'N/A'}
            </dd>
          </div>
        </dl>

        <p className="mt-3 text-xs text-slate-600">
          Fallback subtree traversal used:{' '}
          <span className="font-medium text-slate-900">
            {source?.fallbackTraversalUsed ? 'Yes' : 'No'}
          </span>{' '}
          | Truncated:{' '}
          <span className="font-medium text-slate-900">{report.truncated ? 'Yes' : 'No'}</span>
        </p>

        {source && source.limitations.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            {source.limitations.map((lim, idx) => (
              <li key={`${lim.code}-${idx}`}>
                <strong>{lim.code}:</strong> {lim.message}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
