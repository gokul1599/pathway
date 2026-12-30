#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { Command } from 'commander';
import { createScanCommand } from './commands/scan.js';

function getPathwayVersion(): string {
  // Always reads Pathway's own package.json relative to this compiled module,
  // never from the target repository being scanned.
  const packageJsonUrl = new URL('../../package.json', import.meta.url);
  const raw = readFileSync(packageJsonUrl, 'utf8');
  const parsed = JSON.parse(raw) as { version?: unknown };
  if (typeof parsed.version !== 'string' || parsed.version.trim().length === 0) {
    throw new Error('Pathway package.json is missing a valid version field.');
  }
  return parsed.version;
}

export function createProgram(): Command {
  const program = new Command();

  program
    .name('pathway')
    .description('Open-source developer onboarding and repository intelligence CLI')
    .version(getPathwayVersion());

  program.addCommand(createScanCommand());

  return program;
}

const program = createProgram();
await program.parseAsync(process.argv);
