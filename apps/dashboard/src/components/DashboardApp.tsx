'use client';

import { useEffect, useRef, useState } from 'react';
import {
  clearRecentScans,
  loadRecentScans,
  saveRecentScan,
} from '@/lib/history';
import { validateGitHubUrlClient, validateRefClient } from '@/lib/validation';
import type {
  DashboardScanReport,
  RecentScanSummary,
  ScanApiErrorResponse,
} from '@/types/dashboard';
import { ReportView } from './ReportView';

export function DashboardApp() {
  const [urlInput, setUrlInput] = useState('');
  const [refInput, setRefInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [refError, setRefError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [historyWarning, setHistoryWarning] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [activeTarget, setActiveTarget] = useState<string | null>(null);
  const [report, setReport] = useState<DashboardScanReport | null>(null);
  const [history, setHistory] = useState<RecentScanSummary[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const scanSequenceRef = useRef(0);

  useEffect(() => {
    setHistory(loadRecentScans());
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  async function performScan(rawUrl: string, rawRef?: string) {
    const trimmedUrl = rawUrl.trim();
    const trimmedRef = rawRef?.trim() ?? '';

    setUrlError(null);
    setRefError(null);
    setApiError(null);
    setHistoryWarning(null);

    const urlValidation = validateGitHubUrlClient(trimmedUrl);
    if (!urlValidation.valid) {
      setUrlError(urlValidation.error ?? 'Enter a valid GitHub repository URL.');
      return;
    }

    const refValidation = validateRefClient(trimmedRef);
    if (!refValidation.valid) {
      setRefError(refValidation.error ?? 'Enter a valid branch, tag, or commit SHA.');
      return;
    }

    // Cancel any previous in-flight scan and ignore stale responses.
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = scanSequenceRef.current + 1;
    scanSequenceRef.current = requestId;

    setIsScanning(true);
    setActiveTarget(trimmedRef ? `${trimmedUrl} @ ${trimmedRef}` : trimmedUrl);

    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          repositoryUrl: trimmedUrl,
          ...(trimmedRef ? { ref: trimmedRef } : {}),
        }),
      });

      if (requestId !== scanSequenceRef.current) {
        return;
      }

      const payload = (await response.json()) as DashboardScanReport | ScanApiErrorResponse;

      if (!response.ok) {
        const message =
          'error' in payload && payload.error?.message
            ? payload.error.message
            : 'Unable to scan the requested repository.';
        setApiError(message);
        return;
      }

      const scanReport = payload as DashboardScanReport;
      setReport(scanReport);
      const saved = saveRecentScan(scanReport);
      setHistory(saved.items);
      if (saved.warning) {
        setHistoryWarning(saved.warning);
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }
      if (requestId === scanSequenceRef.current) {
        setApiError('Network error while contacting the Pathway server. Please try again.');
      }
    } finally {
      if (requestId === scanSequenceRef.current) {
        abortControllerRef.current = null;
        setIsScanning(false);
      }
    }
  }

  function handleCancelScan() {
    scanSequenceRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsScanning(false);
    setActiveTarget(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void performScan(urlInput, refInput);
  }

  function handleReset() {
    handleCancelScan();
    setUrlInput('');
    setRefInput('');
    setUrlError(null);
    setRefError(null);
    setApiError(null);
    setHistoryWarning(null);
    setReport(null);
  }

  function handleClearHistory() {
    clearRecentScans();
    setHistory([]);
    setHistoryWarning(null);
  }

  const reportIdentity = report
    ? `${report.rootPath}::${report.source?.requestedRef ?? report.source?.defaultBranch ?? 'default'}::${report.scannedAt}`
    : '';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M9 15l2-6 6-2-2 6-6 2z" />
              </svg>
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-900">Pathway</span>
          </button>

          <nav aria-label="Primary navigation" className="flex items-center gap-4 text-xs font-medium text-slate-600">
            <button type="button" onClick={handleReset} className="hover:text-slate-900">
              Scanner
            </button>
            <a href="#recent-scans" className="hover:text-slate-900">
              History ({history.length})
            </a>
            <a
              href="https://github.com/gokul1599/pathway"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900"
            >
              GitHub ↗
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {!report && (
          <section className="mx-auto max-w-3xl text-center">
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Understand any repository before you contribute.
            </h1>
            <p className="mt-3 text-base text-slate-600">
              Discover how a project is structured, what powers it, how to set it up, and where to
              begin contributing. Read-only static analysis — no cloning, no script execution.
            </p>
          </section>
        )}

        {/* Scan form card */}
        <section
          aria-label="Scan repository"
          className={`rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 ${
            report ? 'mb-6' : 'mx-auto mt-8 max-w-3xl'
          }`}
        >
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
              <div>
                <label
                  htmlFor="repository-url"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  GitHub repository URL
                </label>
                <input
                  id="repository-url"
                  name="repositoryUrl"
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (urlError) setUrlError(null);
                  }}
                  placeholder="https://github.com/owner/repository"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={isScanning}
                  aria-invalid={urlError !== null}
                  aria-describedby={urlError !== null ? 'repository-url-error' : undefined}
                  className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 disabled:bg-slate-50 ${
                    urlError ? 'border-rose-500' : 'border-slate-300'
                  }`}
                />
                {urlError && (
                  <p
                    id="repository-url-error"
                    role="alert"
                    className="mt-1.5 text-xs font-medium text-rose-700"
                  >
                    {urlError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="repository-ref"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Ref (optional)
                </label>
                <input
                  id="repository-ref"
                  name="ref"
                  type="text"
                  value={refInput}
                  onChange={(e) => {
                    setRefInput(e.target.value);
                    if (refError) setRefError(null);
                  }}
                  placeholder="branch, tag, or SHA"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={isScanning}
                  aria-invalid={refError !== null}
                  aria-describedby={refError !== null ? 'repository-ref-error' : undefined}
                  className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 disabled:bg-slate-50 ${
                    refError ? 'border-rose-500' : 'border-slate-300'
                  }`}
                />
                {refError && (
                  <p
                    id="repository-ref-error"
                    role="alert"
                    className="mt-1.5 text-xs font-medium text-rose-700"
                  >
                    {refError}
                  </p>
                )}
              </div>
            </div>

            {apiError && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {apiError}
              </p>
            )}

            {historyWarning && (
              <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {historyWarning}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Public repos require no token. Private repos use the server&apos;s{' '}
                <code className="font-mono">GITHUB_TOKEN</code> environment variable.
              </p>
              <div className="flex items-center gap-2">
                {isScanning && (
                  <button
                    type="button"
                    onClick={handleCancelScan}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                )}
                {!isScanning && (urlInput || refInput || report) && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isScanning}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isScanning ? 'Analyzing...' : 'Analyze repository'}
                </button>
              </div>
            </div>
          </form>

          {isScanning && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950"
            >
              <p className="font-medium">Scanning {activeTarget}</p>
              <p className="mt-1 text-xs text-blue-800">
                Resolving repository, discovering structure, analyzing allowlisted metadata, and
                preparing your onboarding report.
              </p>
            </div>
          )}
        </section>

        {/* Report view keyed per repository + ref + timestamp so UI state always resets */}
        {report && (
          <ReportView
            key={reportIdentity}
            report={report}
            isScanning={isScanning}
            onRescan={(url, ref) => {
              setUrlInput(url);
              setRefInput(ref ?? '');
              void performScan(url, ref);
            }}
            onNewScan={handleReset}
          />
        )}

        {/* Recent local browser history */}
        <section
          id="recent-scans"
          aria-label="Recent scans"
          className={`rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 ${
            report ? 'mt-8' : 'mx-auto mt-8 max-w-3xl'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent scans</h2>
              <p className="text-xs text-slate-500">
                Stored locally in this browser (max 10 compact summaries). Never contains tokens or
                raw file contents.
              </p>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear history
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No scans saved yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput(item.repositoryUrl);
                        setRefInput(item.ref ?? '');
                        setReport(item.report);
                        setApiError(null);
                        setUrlError(null);
                        setRefError(null);
                      }}
                      className="font-medium text-blue-700 hover:underline"
                    >
                      {item.name}
                    </button>
                    {item.ref && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                        {item.ref}
                      </span>
                    )}
                    <p className="text-xs text-slate-500">
                      {new Date(item.scannedAt).toLocaleString()} ·{' '}
                      {item.complete ? 'Complete' : 'Partial'}
                    </p>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-900">
                    {item.score}/100
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
