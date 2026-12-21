import { stat } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { downloadFolder, generateFolder, importFolder, type Deps, type Io } from './commands.ts';
import { apiKeySchema, configPath, readConfig, resolveCredentials, writeConfig } from './config.ts';
import { createClient, type EpoxClient } from './mcp-client.ts';
import packageJson from '../package.json' with { type: 'json' };

export const USAGE = `epox — run Epox on a folder of product photos

Usage
  epox login --key epox_wsk_… [--url https://app.epox.ai]   save an API key (Settings → API Keys, with "Generate")
  epox status [--json]                                     credits and plan of the key's workspace
  epox import <folder> [--i-have-rights]                   one product per photo (asks the upload terms first)
  epox generate <folder> --prompt "…" [look flags] [--yes] price one look for every product, confirm, start
  epox download <folder> [--wait]                          save finished images into <folder>/epox-results/
  epox run <folder> --prompt "…" [look flags] [--yes]      import → generate → download --wait

Look flags
  --name "…"                 the look's name in Epox (default "CLI look")
  --mode studio|lifestyle    studio backdrop or a scene (default lifestyle)
  --aspect 1:1               aspect ratio, as in the app (default 1:1)
  --model <id>               an image model from epox_list_models (default: the workspace's)

Global flags
  --key / EPOX_API_KEY, --url / EPOX_URL    override the saved login
  -h, --help    -v, --version`;

const COMMANDS = ['login', 'status', 'import', 'generate', 'download', 'run'] as const;
type Command = (typeof COMMANDS)[number];
const FOLDER_COMMANDS: ReadonlySet<Command> = new Set(['import', 'generate', 'download', 'run']);
const LOOK_COMMANDS: ReadonlySet<Command> = new Set(['generate', 'run']);

/** A mistake in how the CLI was called: printed with a pointer to --help, exit code 2. */
export class UsageError extends Error {
  constructor(message: string) {
    super(`${message}\nRun \`epox --help\` for usage.`);
    this.name = 'UsageError';
  }
}

const lookFlagsSchema = z.object({
  prompt: z
    .string({ error: 'generate and run need --prompt "the scene".' })
    .trim()
    .min(1, 'generate and run need --prompt "the scene".')
    .max(2000, '--prompt is at most 2000 characters.'),
  name: z.string().trim().min(1, '--name cannot be empty.').max(120, '--name is at most 120 characters.').default('CLI look'),
  mode: z.enum(['studio', 'lifestyle'], { error: '--mode is studio or lifestyle.' }).optional(),
  aspect: z
    .string()
    .trim()
    .regex(/^\d{1,2}:\d{1,2}$/, '--aspect is a ratio such as 1:1, 4:5 or 16:9.')
    .optional(),
  model: z.string().trim().min(1).max(128).optional(),
});

function terminalIo(): Io {
  return {
    log: (line) => console.log(line),
    async confirm(question) {
      if (!process.stdin.isTTY) return false;
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
      } finally {
        rl.close();
      }
    },
  };
}

export interface RunContext {
  env: NodeJS.ProcessEnv;
  io?: Io;
  fetch?: typeof fetch;
  /** Tests inject a client; otherwise one is built from the resolved credentials. */
  client?: EpoxClient;
}

function parseCommandLine(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        key: { type: 'string' },
        url: { type: 'string' },
        prompt: { type: 'string' },
        name: { type: 'string' },
        mode: { type: 'string' },
        aspect: { type: 'string' },
        model: { type: 'string' },
        yes: { type: 'boolean', default: false },
        wait: { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
        'i-have-rights': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (error) {
    // node:util's own wording ("…place it at the end of the command after '--'…") is about its parser, not epox.
    const option = error instanceof Error ? /option '([^']+)'/i.exec(error.message)?.[1] : undefined;
    throw new UsageError(option ? `Unknown or incomplete option ${option}.` : String(error));
  }
}

function lookOptionsFrom(values: Record<string, unknown>) {
  const parsed = lookFlagsSchema.safeParse(values);
  if (!parsed.success) throw new UsageError(parsed.error.issues.map((issue) => issue.message).join('\n'));
  const flags = parsed.data;
  return {
    look: {
      name: flags.name,
      prompt: flags.prompt,
      ...(flags.mode ? { imageMode: flags.mode } : {}),
      ...(flags.aspect ? { aspectRatio: flags.aspect } : {}),
    },
    ...(flags.model ? { imageModel: flags.model } : {}),
    yes: values.yes === true,
  };
}

async function requireFolder(folder: string | undefined, command: Command): Promise<string> {
  if (!folder) throw new UsageError(`epox ${command} needs a folder, as in: epox ${command} ./photos`);
  const info = await stat(folder).catch(() => null);
  if (!info?.isDirectory()) throw new UsageError(`${folder} is not a folder.`);
  return folder;
}

const usageSchema = z.object({
  month: z.string(),
  creditsUsedThisMonth: z.number(),
  credits: z.object({ plan: z.string(), balance: z.number(), lifetimeReserve: z.number(), spendable: z.number() }).nullable(),
});

/** The workspace's credits in one glance; `--json` prints the tool's whole answer. */
function describeUsage(usage: unknown): string[] {
  const parsed = usageSchema.safeParse(usage);
  if (!parsed.success || !parsed.data.credits) return [JSON.stringify(usage, null, 2)];
  const { credits, creditsUsedThisMonth, month } = parsed.data;
  return [
    `Plan:          ${credits.plan}`,
    `Spendable:     ${credits.spendable} credits: ${credits.balance} balance + ${credits.lifetimeReserve} reserve`,
    `Used ${month}: ${creditsUsedThisMonth} credits`,
  ];
}

export async function main(argv: string[], context: RunContext): Promise<number> {
  const { values, positionals } = parseCommandLine(argv);
  const io = context.io ?? terminalIo();
  if (values.version) {
    io.log(packageJson.version);
    return 0;
  }
  const [name, folderArg, ...extra] = positionals;
  if (!name || values.help) {
    io.log(USAGE);
    return name || values.help ? 0 : 1;
  }
  if (!(COMMANDS as readonly string[]).includes(name)) throw new UsageError(`Unknown command "${name}".`);
  const command = name as Command;
  const unexpected = extra[0] ?? (FOLDER_COMMANDS.has(command) ? undefined : folderArg);
  if (unexpected !== undefined) throw new UsageError(`Unexpected argument "${unexpected}". Quote a folder name that has spaces.`);

  const path = configPath(context.env);
  if (command === 'login') {
    const key = values.key ?? context.env.EPOX_API_KEY;
    if (!key) throw new UsageError('epox login needs --key epox_wsk_… (create one in Epox under Settings → API Keys).');
    const apiKey = apiKeySchema.parse(key);
    const baseUrl =
      values.url === undefined ? undefined : z.url({ error: '--url is a full address, such as https://app.epox.ai.' }).parse(values.url);
    const saved = await readConfig(path);
    await writeConfig(path, { ...saved, apiKey, ...(baseUrl ? { baseUrl } : {}) });
    io.log(`Saved to ${path} (readable only by you).`);
    return 0;
  }

  // Everything typed on the command line is checked before the key is read or Epox is called.
  const folder = FOLDER_COMMANDS.has(command) ? await requireFolder(folderArg, command) : '';
  const lookOptions = LOOK_COMMANDS.has(command) ? lookOptionsFrom(values) : null;

  const fetchImpl = context.fetch ?? fetch;
  const client =
    context.client ??
    createClient({ ...(await resolveCredentials({ key: values.key, url: values.url }, context.env, path)), fetch: fetchImpl });
  const deps: Deps = { client, io, fetch: fetchImpl };

  switch (command) {
    case 'status': {
      const usage = await client.callTool('epox_workspace_usage', {});
      for (const line of values.json ? [JSON.stringify(usage, null, 2)] : describeUsage(usage)) io.log(line);
      return 0;
    }
    case 'import':
      await importFolder(folder, deps, { rightsConfirmed: values['i-have-rights'] });
      return 0;
    case 'generate':
      await generateFolder(folder, deps, lookOptions!);
      return 0;
    case 'download':
      await downloadFolder(folder, deps, { wait: values.wait });
      return 0;
    case 'run': {
      await importFolder(folder, deps, { rightsConfirmed: values['i-have-rights'] });
      const jobIds = await generateFolder(folder, deps, lookOptions!);
      if (jobIds.length > 0) await downloadFolder(folder, deps, { wait: true });
      return 0;
    }
  }
}
