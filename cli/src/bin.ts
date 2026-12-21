#!/usr/bin/env node
import { z } from 'zod';
import { main, UsageError } from './cli.ts';
import { EpoxApiError } from './mcp-client.ts';

function describeError(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map((issue) => issue.message).join('\n');
  return error instanceof Error ? error.message : String(error);
}

main(process.argv.slice(2), { env: process.env }).then(
  (code) => process.exit(code),
  (error: unknown) => {
    const message = describeError(error);
    console.error(message);
    // The upload-terms refusal names the settings page where the key's owner accepts them; print it once.
    const settingsUrl =
      error instanceof EpoxApiError && error.data && typeof error.data === 'object' && 'settingsUrl' in error.data
        ? String(error.data.settingsUrl)
        : null;
    if (settingsUrl && !message.includes(settingsUrl)) console.error(`Accept the upload terms here: ${settingsUrl}`);
    // 2: the command line was wrong and nothing was sent. 1: Epox, the key or the folder refused.
    process.exit(error instanceof UsageError ? 2 : 1);
  }
);
