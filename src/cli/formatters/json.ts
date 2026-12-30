import type { ScanReport } from '../../core/types.js';

/**
 * Renders a ScanReport as stable, machine-readable JSON.
 */
export function formatJsonReport(report: ScanReport): string {
  return JSON.stringify(report, null, 2);
}
