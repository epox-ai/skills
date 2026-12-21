import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { DEFAULT_BASE_URL } from './mcp-client.ts';

/** Workspace API keys look like `epox_wsk_live_…` (docs/domains/agent-access-mcp.md §2). */
export const apiKeySchema = z
  .string()
  .trim()
  .regex(/^epox_wsk_[A-Za-z0-9_-]{8,200}$/, 'An Epox API key starts with epox_wsk_ (Settings → API Keys).');

const configSchema = z.object({ apiKey: apiKeySchema.optional(), baseUrl: z.url().optional() });
export type CliConfig = z.infer<typeof configSchema>;

export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'epox', 'config.json');
}

export async function readConfig(path: string): Promise<CliConfig> {
  const raw = await readFile(path, 'utf8').catch(() => null);
  if (raw === null) return {};
  const parsed = configSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error(`${path} is not a valid Epox CLI config. Run \`epox login\` again.`);
  return parsed.data;
}

/** The key is a workspace credential: owner-only file permissions. */
export async function writeConfig(path: string, config: CliConfig): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(configSchema.parse(config), null, 2)}\n`, { mode: 0o600 });
}

/** Precedence: flag → environment → saved config. */
export async function resolveCredentials(
  flags: { key?: string; url?: string },
  env: NodeJS.ProcessEnv,
  path: string
): Promise<{ apiKey: string; baseUrl: string }> {
  const saved = await readConfig(path);
  const apiKey = flags.key ?? env.EPOX_API_KEY ?? saved.apiKey;
  if (!apiKey) throw new Error('Not signed in. Run `epox login --key epox_wsk_…` or set EPOX_API_KEY.');
  const baseUrl = flags.url ?? env.EPOX_URL ?? saved.baseUrl ?? DEFAULT_BASE_URL;
  return { apiKey: apiKeySchema.parse(apiKey), baseUrl: z.url().parse(baseUrl) };
}
