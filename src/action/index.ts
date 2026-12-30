import { PathwayError } from '../core/errors.js';
import { escapeWorkflowCommandData } from './github.js';
import { runAction } from './runner.js';

declare const __PATHWAY_ACTION_VERSION__: string | undefined;

const actionVersion =
  typeof __PATHWAY_ACTION_VERSION__ === 'string' && __PATHWAY_ACTION_VERSION__.length > 0
    ? __PATHWAY_ACTION_VERSION__
    : '0.1.0';

async function main(): Promise<void> {
  try {
    const result = await runAction(process.env, actionVersion);
    process.stdout.write(
      `Pathway scan complete. Readiness score: ${result.outputs.readinessScore}/100, findings: ${result.outputs.findingsCount}, report: ${result.outputs.reportPath}\n`,
    );

    if (result.evaluation.shouldFail) {
      const reason = result.evaluation.reason ?? 'Pathway failure policy triggered.';
      process.stdout.write(`::error::${escapeWorkflowCommandData(reason)}\n`);
      process.exitCode = 1;
    }
  } catch (error) {
    const message =
      error instanceof PathwayError
        ? `[${error.code}] ${error.message}`
        : error instanceof Error
          ? error.message
          : 'An unexpected error occurred while running the Pathway action.';
    process.stdout.write(`::error::${escapeWorkflowCommandData(message)}\n`);
    process.exitCode = 1;
  }
}

await main();
