import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { z } from 'zod';

/**
 * The local side of the CLI: which photos a folder holds, and what Epox already did with them.
 *
 * `create_product` is not idempotent server-side, so the folder keeps a manifest
 * (`.epox/manifest.json`) mapping each photo to its product, each run to its jobs, and each
 * downloaded asset to its file. A re-run skips what the manifest already records.
 */

/** Same set the server accepts for an upload (`UPLOAD_IMAGE_EXTENSIONS` in the platform). */
export const CONTENT_TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export const EXTENSION_BY_CONTENT_TYPE: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
};

export const RESULTS_DIR = 'epox-results';
const MANIFEST_DIR = '.epox';

const manifestSchema = z.object({
  version: z.literal(1),
  products: z.record(z.string(), z.object({ productId: z.string(), imageIds: z.array(z.string()) })),
  runs: z.array(z.object({ runId: z.string(), jobIds: z.array(z.string()), startedAt: z.string() })),
  downloaded: z.record(z.string(), z.string()),
});
export type Manifest = z.infer<typeof manifestSchema>;

export interface LocalPhoto {
  fileName: string;
  path: string;
  contentType: string;
}

/** Top-level image files only, sorted, so a run is deterministic; results and dotfiles are skipped. */
export async function listPhotos(folder: string): Promise<LocalPhoto[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .flatMap((entry) => {
      const contentType = CONTENT_TYPE_BY_EXTENSION[extname(entry.name).toLowerCase()];
      return contentType ? [{ fileName: entry.name, path: join(folder, entry.name), contentType }] : [];
    })
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
}

/** "walnut-desk_01.jpg" → "walnut desk 01": a readable product name the merchant can rename in the app. */
export function productNameFromFile(fileName: string): string {
  const base = fileName.slice(0, fileName.length - extname(fileName).length);
  return base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 255) || 'Product';
}

function manifestPath(folder: string): string {
  return join(folder, MANIFEST_DIR, 'manifest.json');
}

export async function readManifest(folder: string): Promise<Manifest> {
  const raw = await readFile(manifestPath(folder), 'utf8').catch(() => null);
  if (raw === null) return { version: 1, products: {}, runs: [], downloaded: {} };
  return manifestSchema.parse(JSON.parse(raw));
}

/** Write-then-rename, so an interrupted run never leaves a half-written manifest. */
export async function writeManifest(folder: string, manifest: Manifest): Promise<void> {
  await mkdir(join(folder, MANIFEST_DIR), { recursive: true });
  const target = manifestPath(folder);
  await writeFile(`${target}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`);
  await rename(`${target}.tmp`, target);
}
