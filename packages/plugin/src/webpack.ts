import { isBuiltin } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import type { BuildStats, Chunk } from '@vite-bundle-explorer/shared';
import type { KnownStatsModule, StatsModuleReason, WebpackPluginInstance } from 'webpack';

import { consoleLogger } from './lib/logger';
import { writeStats } from './lib/writer';
import { checkStats } from './lib/checker';
import { toRelativeModulePath } from './lib/module-path';

const compress = promisify(gzip);

const SYNTHETIC_MODULE_PREFIX = 'webpack/runtime';
const SYNTHETIC_MODULE_TYPES = ['runtime'];
// webpack appends the concatenation key to identifiers of concatenated module roots,
// e.g. "javascript/esm|/abs/src/index.js|e29b503923a1b313fff2c8cb433f963c"
const CONCATENATED_MODULE_HASH = /\|[0-9a-f]{32}$/;
// external modules, e.g. external node-commonjs "node:fs" or external var "React"
const EXTERNAL_MODULE_NAME = /^external [a-z0-9-]+ "(.+)"$/;

function isVirtualModule(mod: KnownStatsModule): boolean {
  return mod.identifier?.startsWith(SYNTHETIC_MODULE_PREFIX) || SYNTHETIC_MODULE_TYPES.includes(mod.moduleType ?? '');
}

// module names are derived from identifiers in two shapes: the module's own
// "javascript/esm|/full/path/to/module.js" and the issuer path recorded in a reason,
// which may lack the module-type segment; both must normalize to the same name
function stripConcatenatedModuleHash(name: string): string {
  return name.replace(CONCATENATED_MODULE_HASH, '');
}

function getModuleName(mod: KnownStatsModule, root: string): string {
  const { identifier, moduleType } = mod;
  if (!identifier || !moduleType) return '';

  // identifier is "javascript/esm|/full/path/to/module.js"
  const name = identifier.startsWith(`${moduleType}|`)
    ? identifier.slice(moduleType.length + 1)
    : identifier;
  const external = EXTERNAL_MODULE_NAME.exec(name);
  return toRelativeModulePath(root, external ? external[1] : stripConcatenatedModuleHash(name));
}

function getModuleNameByReason(reason: StatsModuleReason, root: string): string {
  const identifier = reason.moduleIdentifier;
  if (!identifier) return '';

  // modules concatenated into another module appear as bare paths without the
  // module-type segment, so strip only the leading segment when present
  const separatorIndex = identifier.indexOf('|');
  const name = separatorIndex === -1 ? identifier : identifier.slice(separatorIndex + 1);
  return toRelativeModulePath(root, stripConcatenatedModuleHash(name));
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
  const check = options?.check ?? true;

  return {
    apply(compiler): void {
      compiler.hooks.done.tapPromise('StatsPlugin', async (stats) => {
        // explicit options: nested modules and reasons are what edges are built from,
        // and they must be requested regardless of the webpack version defaults
        const jsonStats = stats.toJson({
          ids: true,
          chunks: true,
          modules: true,
          chunkModules: true,
          nestedModules: true,
          reasons: true,
        });
        const root = process.cwd();

        const edges = new Set<string>();

        const moduleFileNames: string[] = [];
        const builtInModules: number[] = [];
        // entry points must name modules, like the vite and esbuild plugins do;
        // the viewer matches them against module file names
        const entryPoints: string[] = [];
        for (const mod of jsonStats.modules ?? []) {
          const name = getModuleName(mod, root);
          if (name === '') {
            // eslint-disable-next-line no-continue
            continue;
          }

          if ((mod.reasons ?? []).some((r) => r.type === 'entry') && !entryPoints.includes(name)) {
            entryPoints.push(name);
          }

          if (moduleFileNames.includes(name)) {
            // eslint-disable-next-line no-continue
            continue;
          }

          const index = moduleFileNames.push(name) - 1;
          if (isBuiltin(name)) {
            builtInModules.push(index);
          }
        }

        function collectEdges(mod: KnownStatsModule, index: number): void {
          for (const reason of mod.reasons ?? []) {
            // dependencies of concatenated modules are also recorded as reasons of
            // the concatenation root, whose identifier carries the hash suffix;
            // these duplicate reasons issued under the inner module's own identifier
            if (reason.moduleIdentifier && CONCATENATED_MODULE_HASH.test(reason.moduleIdentifier)) {
              // eslint-disable-next-line no-continue
              continue;
            }

            const source = moduleFileNames.indexOf(getModuleNameByReason(reason, root));
            if (source !== -1) {
              edges.add(`${source},${index}`);
            }
          }

          // modules concatenated into `mod` (reported as "src/index.js + 42 modules")
          // carry their own reasons; their edges are only reachable through this list
          for (const inner of mod.modules ?? []) {
            const innerIndex = moduleFileNames.indexOf(getModuleName(inner, root));
            if (innerIndex !== -1) {
              collectEdges(inner, innerIndex);
            }
          }
        }

        const namedChunks = new Map<string, Chunk>();
        for (const chunk of jsonStats.chunks ?? []) {
          const chunkId = chunk.id?.toString();
          if (chunkId === undefined) {
            // eslint-disable-next-line no-continue
            continue;
          }

          const c: Chunk = {
            fileName: chunk.files[0],
            modules: [],
            minifiedLength: 0,
            compressedLength: 0,
          };
          namedChunks.set(chunkId, c);

          for (const mod of chunk.modules ?? []) {
            const index = moduleFileNames.indexOf(getModuleName(mod, root));
            if (index === -1) {
              // eslint-disable-next-line no-continue
              continue;
            }

            // a concatenated module ("src/index.js + 42 modules") reports the
            // combined size; emit the nested modules instead so that every module
            // keeps its own size and the chunk lists one module per file
            const nested = mod.modules;
            const listed = nested && nested.length > 0 ? nested : [mod];
            for (const inner of listed) {
              const innerIndex = moduleFileNames.indexOf(getModuleName(inner, root));
              if (innerIndex === -1) {
                // eslint-disable-next-line no-continue
                continue;
              }

              c.modules.push({
                fileNameIndex: innerIndex,
                renderedLength: inner.size ?? 0,
                virtual: isVirtualModule(inner) || undefined,
              });
            }

            collectEdges(mod, index);
          }
        }

        // chunk files are already emitted when the done hook runs, so both sizes
        // come from the file on disk; -1 marks a size that could not be measured
        const outputPath = stats.compilation.outputOptions.path ?? process.cwd();
        for (const c of namedChunks.values()) {
          // eslint-disable-next-line no-await-in-loop
          const contents = await readFile(join(outputPath, c.fileName)).catch(() => undefined);
          if (contents !== undefined) {
            c.minifiedLength = contents.length;
            // eslint-disable-next-line no-await-in-loop
            c.compressedLength = (await compress(contents)).length;
          } else {
            c.minifiedLength = -1;
            c.compressedLength = -1;
          }
        }

        const buildStats: BuildStats = {
          bundler: 'webpack',
          pluginApi: 'webpack',
          entryPoints,
          moduleFileNames,
          builtInModules,
          chunks: Array.from(namedChunks.values()),
          importGraph: {
            edges: Array.from(edges.values()).map((e) => {
              const [source, target] = e.split(',');
              return [Number.parseInt(source, 10), Number.parseInt(target, 10)];
            }),
          },
        };

        await writeStats(buildStats, {
          reportDirectoryName: options?.reportDirectoryName,
          root,
          emitHtml: options?.emitHtml,
          emitJson: options?.emitJson,
          logger,
        });

        if (check) {
          checkStats(buildStats, {
            logger,
            failOnWarning: options?.failOnWarning,
          });
        }
      });
    },
  };
}
