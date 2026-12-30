import { Command, InvalidArgumentError } from 'commander';
import { PathwayError } from '../../core/errors.js';
import { scanRepository } from '../../core/scanner.js';
import type { ScanOptions } from '../../core/types.js';
import { formatJsonReport } from '../formatters/json.js';
import { formatTerminalReport } from '../formatters/terminal.js';

interface ScanCommandFlags {
  json?: boolean;
  maxFiles?: number;
  maxDepth?: number;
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
    .description('Safely inspect a local repository and report its structure, stack, and onboarding essentials')
    .argument('[path]', 'Path to the local repository directory', '.')
    .option('--json', 'Output the scan report as machine-readable JSON')
    .option('--max-files <number>', 'Maximum number of files to scan', parsePositiveInteger)
    .option('--max-depth <number>', 'Maximum directory depth to traverse', parsePositiveInteger)
    .action(async (targetPath: string, flags: ScanCommandFlags) => {
      const scanOptions: ScanOptions = {
        ...(flags.maxFiles !== undefined ? { maxFiles: flags.maxFiles } : {}),
        ...(flags.maxDepth !== undefined ? { maxDepth: flags.maxDepth } : {}),
      };

      try {
        const report = await scanRepository(targetPath, scanOptions);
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
