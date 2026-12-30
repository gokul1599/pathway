import { Command, InvalidArgumentError } from 'commander';
import { PathwayError } from '../../core/errors.js';
import { scanRepository } from '../../core/scanner.js';
import type { ScanOptions } from '../../core/types.js';
import { scanGitHubRepository } from '../../github/scanner.js';
import { isRemoteUrlInput } from '../../github/url.js';
import { formatJsonReport } from '../formatters/json.js';
import { formatTerminalReport } from '../formatters/terminal.js';

interface ScanCommandFlags {
  json?: boolean;
  maxFiles?: number;
  maxDepth?: number;
  ref?: string;
}

function parsePositiveInteger(value: string): number {
  if (!/^\d+$/.test(value)) {
    throw new InvalidArgumentError(`Expected a positive integer, received "${value}".`);
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new InvalidArgumentError(`Expected a positive integer greater than 0, received "${value}".`);
  }
  return parsed;
}

export function createScanCommand(): Command {
  const command = new Command('scan');

  command
    .description(
      'Safely inspect a local repository directory or a GitHub repository URL (read-only static analysis).',
    )
    .argument(
      '[target]',
      'Local repository path or canonical GitHub URL (https://github.com/owner/repository)',
      '.',
    )
    .option('--json', 'Output the scan report as machine-readable JSON')
    .option('--ref <ref>', 'Git branch, tag, or commit SHA to scan (remote GitHub URLs only)')
    .option('--max-files <number>', 'Maximum number of files / tree entries to scan', parsePositiveInteger)
    .option('--max-depth <number>', 'Maximum directory depth to traverse (local scans)', parsePositiveInteger)
    .addHelpText(
      'after',
      [
        '',
        'Examples:',
        '  pathway scan .',
        '  pathway scan https://github.com/owner/repository',
        '  pathway scan https://github.com/owner/repository --ref main --json',
        '',
        'Authentication (private repos / higher rate limits):',
        '  Set the GITHUB_TOKEN environment variable (read-only Metadata and Contents permissions).',
        '  Public repositories work without a token. Tokens are never accepted as CLI flags.',
      ].join('\n'),
    )
    .action(async (target: string, flags: ScanCommandFlags) => {
      try {
        let report;
        if (isRemoteUrlInput(target)) {
          report = await scanGitHubRepository(target, {
            ...(flags.ref !== undefined ? { ref: flags.ref } : {}),
            ...(flags.maxFiles !== undefined ? { limits: { maxTreeEntries: flags.maxFiles } } : {}),
          });
        } else {
          if (flags.ref !== undefined) {
            throw new PathwayError(
              'INVALID_REPOSITORY_PATH',
              'The --ref flag is only supported when scanning a GitHub repository URL.',
            );
          }
          const scanOptions: ScanOptions = {
            ...(flags.maxFiles !== undefined ? { maxFiles: flags.maxFiles } : {}),
            ...(flags.maxDepth !== undefined ? { maxDepth: flags.maxDepth } : {}),
          };
          report = await scanRepository(target, scanOptions);
        }

        const output = flags.json === true ? formatJsonReport(report) : formatTerminalReport(report);
        process.stdout.write(`${output}\n`);
      } catch (error) {
        if (error instanceof PathwayError) {
          process.stderr.write(`Error [${error.code}]: ${error.message}\n`);
        } else if (error instanceof Error) {
          process.stderr.write(`Error: ${error.message}\n`);
        } else {
          process.stderr.write('Error: An unexpected error occurred during scanning.\n');
        }
        process.exitCode = 1;
      }
    });

  return command;
}
