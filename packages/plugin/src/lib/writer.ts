import { dirname, join } from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import type { BuildStats } from '@vite-bundle-explorer/shared';

import type { Logger } from './logger';

const REPORT_DIR_NAME = 'bundle-report';

interface WriteStatsOptions {
  reportDirectoryName?: string;
  root: string;
  emitHtml?: boolean;
  emitJson?: boolean;
  logger: Logger;
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await fs.stat(path)).isDirectory();
  } catch {
    return false;
  }
}

// dist-ui ships next to dist-plugin in the published package; in the workspace it
// lives in the viewer package (built output or source run)
const UI_DIR_CANDIDATES = [
  ['..', 'dist-ui'],
  [
    '..',
    '..',
    'viewer',
    'dist-ui',
  ],
  [
    '..',
    '..',
    '..',
    'viewer',
    'dist-ui',
  ],
] as const;

async function resolveUiDir(moduleDir: string): Promise<string> {
  for (const parts of UI_DIR_CANDIDATES) {
    const candidate = join(moduleDir, ...parts);
    // eslint-disable-next-line no-await-in-loop
    if (await isDirectory(candidate)) return candidate;
  }
  throw new Error(`Bundle explorer UI assets not found relative to ${moduleDir}`);
}

export async function writeStats(stats: BuildStats, options: WriteStatsOptions) {
  const reportDirectoryName = options.reportDirectoryName ?? REPORT_DIR_NAME;
  const emitHtml = options.emitHtml ?? true;
  const emitJson = options.emitJson ?? false;
  const { root, logger } = options;

  // create a target directory
  const target = join(root, reportDirectoryName);
  await fs.rm(target, { recursive: true, force: true });
  await fs.mkdir(target, { recursive: true });

  if (emitHtml) {
    const source = await resolveUiDir(dirname(fileURLToPath(import.meta.url)));
    const names = await fs.readdir(source);

    await Promise.all(
      names.map((name) => fs.cp(join(source, name), join(target, name), { recursive: true })),
    );

    let html = await fs.readFile(join(target, 'index.html'), 'utf-8');
    html = html.replace('%BUNDLE_STATS%', JSON.stringify(stats).replaceAll("'", "\\'"));
    await fs.writeFile(join(target, 'index.html'), html);
  }

  if (emitJson) {
    await fs.writeFile(join(target, 'stats.json'), JSON.stringify(stats, null, 2));
  }

  logger.info(`Bundle stats saved to ${target}`);
  if (emitHtml) {
    logger.info(`Run "npx vite-bundle-explorer ${target}" to view the stats`);
  }
}
