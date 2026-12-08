import type { BuildStats, Chunk } from '@vite-bundle-explorer/shared';
import type { KnownStatsModule, StatsModuleReason, WebpackPluginInstance } from 'webpack';

import { consoleLogger } from './lib/logger';
import { writeStats } from './lib/writer';
import { checkStats } from './lib/checker';

const SYNTHETIC_MODULE_PREFIX = 'webpack/runtime';
const SYNTHETIC_MODULE_TYPES = ['runtime'];
function isVirtualModule(mod: KnownStatsModule): boolean {
  return mod.identifier?.startsWith(SYNTHETIC_MODULE_PREFIX) || SYNTHETIC_MODULE_TYPES.includes(mod.moduleType ?? '');
}

function getModuleName(mod: KnownStatsModule): string {
  const { identifier, moduleType } = mod;
  if (!identifier || !moduleType) return '';

  // identifier is "javascript/esm|/full/path/to/module.js"
  if (identifier?.startsWith(moduleType)) {
    return identifier.slice(moduleType.length + 1);
  }
  // synthetic module like "webpack/runtime/define property getters"
  return identifier;
}
function getModuleNameByReason(reason: StatsModuleReason): string {
  return reason.moduleIdentifier?.split('|')[1] ?? '';
}

interface WebpackStatsPluginOptions {
  reportDirectoryName?: string;
  emitHtml?: boolean;
  emitJson?: boolean;
  check?: boolean;
  failOnWarning?: boolean;
}

export function statsPlugin(options?: WebpackStatsPluginOptions): WebpackPluginInstance {
  const logger = consoleLogger;

  return {
    apply(compiler): void {
      compiler.hooks.done.tapPromise('StatsPlugin', async (stats) => {
        const jsonStats = stats.toJson();

        const edges = new Set<string>();

        const moduleFileNames: string[] = [];
        for (const mod of jsonStats.modules ?? []) {
          const name = getModuleName(mod);
          if (name !== '' && !moduleFileNames.includes(name)) {
            moduleFileNames.push(name);
          }
        }

        const namedChunks = new Map<string, Chunk>();
        for (const chunk of jsonStats.chunks ?? []) {
          const chunkId = chunk.id?.toString();
          if (chunk === undefined) {
            // eslint-disable-next-line no-continue
            continue;
          }

          const c: Chunk = {
            fileName: chunk.files[0],
            modules: [],
            minifiedLength: 0,
            compressedLength: 0,
          };
          namedChunks.set(chunkId!, c);

          for (const mod of chunk.modules ?? []) {
            const index = moduleFileNames.indexOf(getModuleName(mod));
            if (index !== -1) {
              c.modules.push({
                fileNameIndex: index,
                renderedLength: mod.size ?? 0,
                virtual: isVirtualModule(mod) || undefined,
              });
            }

            const sources = mod.reasons
              ?.map((r) => moduleFileNames.indexOf(getModuleNameByReason(r)))
              .filter((i) => i !== -1);

            for (const s of sources ?? []) {
              edges.add(`${s},${index}`);
            }
          }
        }

        const buildStats: BuildStats = {
          entryPoints: Object.values(jsonStats.entrypoints ?? {}).map((e) => e.assets?.at(0)?.name ?? ''),
          moduleFileNames,
          builtInModules: [],
          chunks: Array.from(namedChunks.values()),
          importGraph: {
            edges: Array.from(edges.values()).map((e) => {
              const [source, target] = e.split(',');
              return [Number.parseInt(source, 10), Number.parseInt(target, 10)];
            }),
          },
        };

        const root = process.cwd();
        await writeStats(buildStats, {
          reportDirectoryName: options?.reportDirectoryName,
          root,
          emitHtml: options?.emitHtml,
          emitJson: options?.emitJson,
          logger,
        });

        if (options?.check) {
          checkStats(buildStats, {
            logger,
            failOnWarning: options?.failOnWarning,
          });
        }
      });
    },
  };
}
