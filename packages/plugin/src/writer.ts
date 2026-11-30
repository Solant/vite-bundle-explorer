import { join } from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import type { BuildStats } from '@vite-bundle-explorer/shared';

import { createLogger, type Logger } from './logger';

const REPORT_DIR_NAME = 'bundle-report';

interface WriteStatsOptions {
  reportDirectoryName?: string;
  root: string;
  emitHtml?: boolean;
  emitJson?: boolean;
  logger?: Logger;
}

export async function writeStats(stats: BuildStats, options: WriteStatsOptions) {
  const logger = options.logger ?? createLogger();

  const reportDirectoryName = options.reportDirectoryName ?? REPORT_DIR_NAME;
  const emitHtml = options.emitHtml ?? true;
  const emitJson = options.emitJson ?? false;
  const { root } = options;

  // create a target directory
  const target = join(root, reportDirectoryName);
  await fs.rm(target, { recursive: true, force: true });
  await fs.mkdir(target, { recursive: true });

  if (emitHtml) {
    const source = join(fileURLToPath(import.meta.url), '..', '..', 'dist-ui');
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
