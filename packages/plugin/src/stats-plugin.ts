import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { isBuiltin } from 'node:module';

import { type Plugin } from 'vite';
import { type BuildStats, type Chunk } from '@vite-bundle-explorer/shared';

import { writeStats } from './lib/writer';
import { checkStats } from './lib/checker';
import type { Logger } from './lib/logger';

const compress = promisify(gzip);

function upsertNodeIndex(nodes: string[], item: string): number {
  const index = nodes.indexOf(item);
  return index === -1 ? nodes.push(item) - 1 : index;
}

interface StatsPluginOptions {
  enabled?: boolean;
  reportDirectoryName?: string;
  reportCompressedSize?: boolean;
  emitHtml?: boolean;
  emitJson?: boolean;
  check?: boolean;
  failOnWarning?: boolean;
}

export function statsPlugin(options?: StatsPluginOptions) {
  const check = options?.check ?? true;

  const root = process.cwd();
  const outDir: string = '';
  let enabled = options?.enabled ?? true;
  const reportCompressed = true;

  function truncatePath(filePath: string) {
    let index = 0;
    const normalizedPath = filePath.replaceAll('\u0000', '');

    if (outDir && normalizedPath.startsWith(outDir)) {
      index = outDir.length;
    } else if (root && normalizedPath.startsWith(root)) {
      index = root.length;
    }

    return index > 0 ? normalizedPath.substring(index + 1) : normalizedPath;
  }

  const edges = new Set<string>();
  const stats: BuildStats = {
    entryPoints: [], chunks: [], importGraph: { edges: [] }, moduleFileNames: [], builtInModules: [],
  };

  const plugin: Plugin = {
    name: 'stats-plugin',
    // vite specific hook
    configResolved(config) {
      // disable during dev mode
      enabled &&= config.env.PROD;
    },
    resolveId: {
      order: 'pre',
      async handler(source, importer, resolveOptions) {
        if (!enabled) {
          return;
        }

        // skip bundle root element
        if (!importer) {
          return;
        }

        if (stats.entryPoints.length === 0) {
          stats.entryPoints.push(truncatePath(importer));
        }

        const result = await this.resolve(source, importer, { ...resolveOptions, skipSelf: true });
        if (!result) {
          return;
        }

        const parent = upsertNodeIndex(stats.moduleFileNames, truncatePath(importer));
        const child = upsertNodeIndex(stats.moduleFileNames, truncatePath(result.id));
        if (isBuiltin(truncatePath(result.id)) && !stats.builtInModules.includes(child)) {
          stats.builtInModules.push(child);
        }
        edges.add(`${parent},${child}`);
      },
    },
    generateBundle: {
      async handler(_options, bundle) {
        if (!enabled) {
          return;
        }

        for (const [_name, chunk] of Object.entries(bundle)) {
          if (chunk.type !== 'chunk') {
            // eslint-disable-next-line no-continue
            continue;
          }

          const currentChunk: Chunk = {
            fileName: chunk.fileName,
            modules: [],
            minifiedLength: -1,
            compressedLength: -1,
          };
          stats.chunks.push(currentChunk);

          for (const [moduleName, mod] of Object.entries(chunk.modules)) {
            const fileName = truncatePath(moduleName);
            currentChunk.modules.push({
              fileNameIndex: upsertNodeIndex(stats.moduleFileNames, fileName),
              renderedLength: mod.renderedLength,
              virtual: moduleName.startsWith('\u0000') ? true : undefined,
            });
          }
        }

        stats.importGraph.edges = Array.from(edges).map((edge) => {
          const pair = edge.split(',');
          return [Number.parseInt(pair[0], 10), Number.parseInt(pair[1], 10)];
        });
      },
    },
    async writeBundle(_options, bundle) {
      for (const [_name, chunk] of Object.entries(bundle)) {
        if (chunk.type !== 'chunk') {
          // eslint-disable-next-line no-continue
          continue;
        }

        const chunkStats = stats.chunks.find((c) => c.fileName === chunk.fileName);
        if (!chunkStats) {
          // eslint-disable-next-line no-continue
          continue;
        }

        chunkStats.minifiedLength = chunk.code.length;
        if (reportCompressed) {
          // eslint-disable-next-line no-await-in-loop
          chunkStats.compressedLength = (await compress(chunk.code)).length;
        }
      }
    },
    async closeBundle(error) {
      const logger: Logger = {
        info: this.info,
        warn: this.warn,
      };

      if (!enabled || error) {
        return;
      }
      // prevent this hook from being called again for a different format
      enabled = false;

      await writeStats(stats, {
        reportDirectoryName: options?.reportDirectoryName,
        root,
        emitHtml: options?.emitHtml,
        emitJson: options?.emitJson,
        logger,
      });

      if (check) {
        checkStats(stats, {
          failOnWarning: options?.failOnWarning,
          logger,
        });
      }
    },
  };

  return plugin;
}
