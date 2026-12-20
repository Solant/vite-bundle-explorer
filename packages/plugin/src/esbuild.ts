import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { isBuiltin } from 'node:module';

import { type Plugin } from 'esbuild';
import type { BuildStats, Chunk } from '@vite-bundle-explorer/shared';

import { consoleLogger } from './lib/logger';
import { checkStats } from './lib/checker';
import { writeStats } from './lib/writer';
import { toRelativeModulePath } from './lib/module-path';

const compress = promisify(gzip);

function upsertNodeIndex(nodes: string[], item: string): number {
  const index = nodes.indexOf(item);
  return index === -1 ? nodes.push(item) - 1 : index;
}

function versionToNumber(version: string): number | undefined {
  const [
    major,
    minor,
    patch,
  ] = version.split('.').map((i) => Number.parseInt(i, 10));
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return undefined;
  }
  return major * 10000 + minor * 100 + patch;
}

const SUPPORTED_VERSION = versionToNumber('0.9.0')!;

interface EsbuildStatsPluginOptions {
  reportDirectoryName?: string;
  emitHtml?: boolean;
  emitJson?: boolean;
  check?: boolean;
  failOnWarning?: boolean;
}

export function esbuildStatsPlugin(options?: EsbuildStatsPluginOptions): Plugin {
  const check = options?.check ?? true;
  const failOnWarning = options?.failOnWarning ?? false;

  const logger = consoleLogger;

  return {
    name: 'esbuild-stats-plugin',
    setup(build) {
      const version = versionToNumber(build.esbuild.version);
      if (version === undefined) {
        logger.warn('[vite-bundle-explorer] Unknown esbuild version, compatibility unknown');
      } else if (version < SUPPORTED_VERSION) {
        throw new Error('[vite-bundle-explorer] Unsupported esbuild version, version 0.9.0 or higher is required');
      }

      // eslint-disable-next-line no-param-reassign
      build.initialOptions.metafile = true;

      build.onEnd(async ({ metafile, outputFiles }) => {
        if (metafile === undefined) {
          throw new Error('metafile is undefined');
        }

        const root = process.cwd();
        const stats: BuildStats = {
          bundler: 'esbuild',
          pluginApi: 'esbuild',
          chunks: [],
          entryPoints: [],
          moduleFileNames: Object.keys(metafile.inputs)
            .map((input) => toRelativeModulePath(root, input)),
          builtInModules: [],
          importGraph: {
            edges: [],
          },
        };
        const edges = new Set<string>();

        for (const [path, { imports }] of Object.entries(metafile.inputs)) {
          const source = stats.moduleFileNames.indexOf(toRelativeModulePath(root, path));
          for (const imp of imports) {
            // external imports are not part of the bundle, only node builtins are tracked
            if (imp.external) {
              if (isBuiltin(imp.path)) {
                const target = upsertNodeIndex(
                  stats.moduleFileNames,
                  toRelativeModulePath(root, imp.path),
                );
                if (!stats.builtInModules.includes(target)) {
                  stats.builtInModules.push(target);
                }
                edges.add(`${source},${target}`);
              }
              // eslint-disable-next-line no-continue
              continue;
            }

            const target = stats.moduleFileNames.indexOf(toRelativeModulePath(root, imp.path));
            if (target === -1) {
              logger.warn(`[vite-bundle-explorer] Could not find target for ${imp.path}`);
            } else {
              edges.add(`${source},${target}`);
            }
          }
        }
        stats.importGraph.edges = Array.from(edges).map((edge) => {
          const [source, target] = edge.split(',');
          return [Number.parseInt(source, 10), Number.parseInt(target, 10)];
        });

        for (const [path, output] of Object.entries(metafile.outputs)) {
          // source maps are emitted as outputs but are not chunks
          if (path.endsWith('.map')) {
            // eslint-disable-next-line no-continue
            continue;
          }

          const entryPoint = output.entryPoint === undefined
            ? undefined
            : toRelativeModulePath(root, output.entryPoint);
          if (entryPoint !== undefined && !stats.entryPoints.includes(entryPoint)) {
            stats.entryPoints.push(entryPoint);
          }

          const chunk: Chunk = {
            fileName: path,
            minifiedLength: output.bytes,
            compressedLength: -1,
            modules: Object.entries(output.inputs).map(([input, { bytesInOutput }]) => ({
              fileNameIndex: stats.moduleFileNames.indexOf(toRelativeModulePath(root, input)),
              renderedLength: bytesInOutput,
            })),
          };

          // outputFiles is only populated with write: false, otherwise read the file from disk
          const contents = outputFiles?.find((file) => file.path === path)?.contents
            // eslint-disable-next-line no-await-in-loop
            ?? await fs.readFile(path).catch(() => undefined);
          if (contents !== undefined) {
            // eslint-disable-next-line no-await-in-loop
            chunk.compressedLength = (await compress(contents)).length;
          }

          stats.chunks.push(chunk);
        }

        await writeStats(stats, {
          reportDirectoryName: options?.reportDirectoryName,
          root,
          emitHtml: options?.emitHtml,
          emitJson: options?.emitJson,
          logger,
        });

        if (check) {
          checkStats(stats, {
            logger,
            failOnWarning,
          });
        }
      });
    },
  };
}
