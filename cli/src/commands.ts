import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { EpoxClient } from './mcp-client.ts';
import { EXTENSION_BY_CONTENT_TYPE, RESULTS_DIR, listPhotos, productNameFromFile, readManifest, writeManifest } from './folder.ts';

/**
 * The CLI's tasks over a local folder. Each one is a sequence of existing MCP tools — the CLI adds
 * no server behavior, so whatever the app and MCP refuse, the CLI is refused too.
 */

export interface Io {
  log(line: string): void;
  /** A yes/no question; a non-interactive shell answers no. */
  confirm(question: string): Promise<boolean>;
}

export interface Deps {
  client: EpoxClient;
  io: Io;
  /** For the presigned upload PUT and the result download: never sent the API key. */
  fetch: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * The upload attestation as the app words it (`UPLOAD_ATTESTATION_COPY.points` in
 * `apps/epox-platform/components/legal/legal-copy.ts`; the "upload attestation copy" test in
 * `client-and-config.test.ts` keeps them equal).
 * This is the CLI's local pre-gate, asked before any file is read; the binding acceptance is the
 * key owner's, which the server checks on every upload (`resolveAgentUploadAttestation`).
 */
export const UPLOAD_ATTESTATION_POINTS = [
  'You own, or have a licence to use, everything you upload — including product photos, logos and brand marks.',
  'If a real person appears, you have their written permission — for anyone under 18, from their parent or guardian — and images of minors are ordinary product imagery only.',
  'You will not upload other people’s private or intimate images, impersonate real people, or use Epox to infringe anyone’s rights.',
  'Epox output is AI-generated. You are responsible for disclosing that wherever the law or a platform requires it.',
] as const;

const preparedUploadSchema = z.object({ uploadKey: z.string().min(1), uploadUrl: z.string().url(), contentType: z.string() });
const createdProductSchema = z.object({ productId: z.string().min(1), imageIds: z.array(z.string()) });
const dryRunSchema = z.object({
  dryRun: z.literal(true),
  allowed: z.boolean(),
  confirmSummary: z.string(),
  confirmToken: z.string().optional(),
  blockedReason: z.string().nullish(),
});
const startedRunSchema = z.object({ runId: z.string(), jobIds: z.array(z.string()), expectedImageCount: z.number().optional() });
const waitSchema = z.object({
  allTerminal: z.boolean(),
  pollAfterSeconds: z.number().nullable(),
  jobs: z.array(
    // An asset id becomes a local file name, so it must not be able to name a path.
    z.object({ id: z.string(), status: z.string(), assetIds: z.array(z.string().regex(/^[\w-]{1,128}$/)), error: z.string().nullish() })
  ),
  notFound: z.array(z.string()).default([]),
});
// `asset` is null when the id is not (or no longer) an asset of this workspace.
const assetSchema = z.object({ asset: z.object({ url: z.string().url().nullish() }).loose().nullable() });

/** The job states `epox_wait_jobs` treats as final. */
const TERMINAL_STATUSES: ReadonlySet<string> = new Set(['completed', 'failed', 'cancelled']);
/** `epox_wait_jobs` takes at most 12 ids and holds the request at most 25 s. */
const WAIT_BATCH = 12;
const WAIT_SECONDS = 25;
/** `epox_start_generation` takes at most 100 productIds. */
const MAX_RUN_PRODUCTS = 100;

export async function importFolder(folder: string, deps: Deps, options: { rightsConfirmed: boolean }): Promise<string[]> {
  const { client, io } = deps;
  const manifest = await readManifest(folder);
  const pending = (await listPhotos(folder)).filter((photo) => !manifest.products[photo.fileName]);
  if (pending.length === 0) {
    io.log('Nothing new to import: every photo in this folder is already an Epox product.');
    return [];
  }

  if (!options.rightsConfirmed) {
    io.log(`Before you upload ${pending.length} photo${pending.length === 1 ? '' : 's'}:`);
    for (const point of UPLOAD_ATTESTATION_POINTS) io.log(`  • ${point}`);
    if (!(await io.confirm('I confirm all of the above.'))) throw new Error('Upload cancelled: nothing was uploaded.');
  }

  const created: string[] = [];
  for (const photo of pending) {
    const prepared = preparedUploadSchema.parse(
      await client.callTool('epox_prepare_image_upload', { contentType: photo.contentType, fileName: photo.fileName })
    );
    const put = await deps.fetch(prepared.uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': prepared.contentType },
      body: await readFile(photo.path),
    });
    if (!put.ok) throw new Error(`Uploading ${photo.fileName} failed (HTTP ${put.status}). Run the command again to retry it.`);

    const product = createdProductSchema.parse(
      await client.callTool('epox_create_product', { name: productNameFromFile(photo.fileName), uploadKeys: [prepared.uploadKey] })
    );
    // Recorded per photo, so a failure halfway never re-creates the products already made.
    manifest.products[photo.fileName] = product;
    await writeManifest(folder, manifest);
    created.push(product.productId);
    io.log(`✓ ${photo.fileName} → product ${product.productId}`);
  }
  return created;
}

export interface Look {
  name: string;
  prompt: string;
  imageMode?: 'studio' | 'lifestyle';
  aspectRatio?: string;
}

/** Prices the run, shows the summary, and starts it only with the user's yes (or `--yes`). */
export async function generateFolder(
  folder: string,
  deps: Deps,
  options: { look: Look; imageModel?: string; yes: boolean }
): Promise<string[]> {
  const { client, io } = deps;
  const manifest = await readManifest(folder);
  const productIds = Object.values(manifest.products).map((product) => product.productId);
  if (productIds.length === 0) throw new Error('No products yet. Run `epox import <folder>` first.');
  // shortcut: one run per folder, capped at the tool's 100 products; split bigger folders until the CLI batches runs.
  if (productIds.length > MAX_RUN_PRODUCTS) {
    throw new Error(`This folder has ${productIds.length} products; one run takes at most ${MAX_RUN_PRODUCTS}. Split the folder.`);
  }

  // One call for every product: one session for the look, one image per product (the app's Batch mode).
  const request = {
    productIds,
    looks: [options.look],
    ...(options.imageModel ? { imageModel: options.imageModel } : {}),
  };
  const quote = dryRunSchema.parse(await client.callTool('epox_start_generation', { ...request, dryRun: true }));
  io.log(quote.confirmSummary);
  if (!quote.allowed || !quote.confirmToken) {
    throw new Error(`Epox will not start this run: ${quote.blockedReason ?? 'it is not allowed on this workspace right now'}.`);
  }
  if (!options.yes && !(await io.confirm('Start it and spend these credits?'))) {
    io.log('Not started: no credits were spent.');
    return [];
  }

  const started = startedRunSchema.parse(
    await client.callTool('epox_start_generation', {
      ...request,
      confirmToken: quote.confirmToken,
      // A retried request (a dropped connection) returns the run it already started instead of paying twice.
      idempotencyKey: crypto.randomUUID(),
    })
  );
  manifest.runs.push({ runId: started.runId, jobIds: started.jobIds, startedAt: new Date().toISOString() });
  await writeManifest(folder, manifest);
  io.log(`Started run ${started.runId}: ${started.jobIds.length} job${started.jobIds.length === 1 ? '' : 's'}.`);
  return started.jobIds;
}

/** Waits for every recorded job and saves each finished asset into `<folder>/epox-results/`. */
export async function downloadFolder(folder: string, deps: Deps, options: { wait: boolean }): Promise<string[]> {
  const { client, io } = deps;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const manifest = await readManifest(folder);
  const jobIds = [...new Set(manifest.runs.flatMap((run) => run.jobIds))];
  if (jobIds.length === 0) {
    io.log('No runs recorded for this folder. Run `epox generate <folder>` first.');
    return [];
  }

  const assetIds: string[] = [];
  let running = 0;
  for (let start = 0; start < jobIds.length; start += WAIT_BATCH) {
    const batch = jobIds.slice(start, start + WAIT_BATCH);
    let state = waitSchema.parse(
      await client.callTool('epox_wait_jobs', { jobIds: batch, timeoutSeconds: options.wait ? WAIT_SECONDS : 0 })
    );
    if (options.wait && !state.allTerminal) io.log(`Waiting for ${batch.length} job${batch.length === 1 ? '' : 's'} to finish…`);
    while (options.wait && !state.allTerminal) {
      await sleep((state.pollAfterSeconds ?? 5) * 1000);
      state = waitSchema.parse(await client.callTool('epox_wait_jobs', { jobIds: batch, timeoutSeconds: WAIT_SECONDS }));
    }
    for (const id of state.notFound) io.log(`✗ job ${id} is not in this workspace any more`);
    for (const job of state.jobs) {
      if (job.status === 'failed' || job.status === 'cancelled') io.log(`✗ job ${job.id} ${job.status}: ${job.error ?? 'no reason given'}`);
      assetIds.push(...job.assetIds);
    }
    running += state.jobs.filter((job) => !TERMINAL_STATUSES.has(job.status)).length;
  }

  const saved: string[] = [];
  for (const assetId of assetIds) {
    if (manifest.downloaded[assetId]) continue;
    const { asset } = assetSchema.parse(await client.callTool('epox_get_asset', { id: assetId, includeDownloadUrl: true }));
    if (!asset?.url) {
      io.log(asset ? `✗ asset ${assetId} has no file yet` : `✗ asset ${assetId} was deleted in Epox`);
      continue;
    }
    const response = await deps.fetch(asset.url);
    if (!response.ok) throw new Error(`Downloading asset ${assetId} failed (HTTP ${response.status}).`);
    const contentType = (response.headers.get('content-type') ?? '').split(';')[0]!.trim();
    const fileName = `${assetId}.${EXTENSION_BY_CONTENT_TYPE[contentType] ?? 'bin'}`;
    await mkdir(join(folder, RESULTS_DIR), { recursive: true });
    await writeFile(join(folder, RESULTS_DIR, fileName), Buffer.from(await response.arrayBuffer()));
    manifest.downloaded[assetId] = fileName;
    await writeManifest(folder, manifest);
    saved.push(fileName);
    io.log(`↓ ${RESULTS_DIR}/${fileName}`);
  }
  if (running > 0) {
    io.log(`${running} job${running === 1 ? ' is' : 's are'} still running. Run \`epox download <folder>\` again, or add --wait.`);
  } else if (saved.length === 0 && assetIds.length > 0) {
    io.log(`Everything finished is already in ${RESULTS_DIR}/.`);
  }
  return saved;
}
