import type { BuildStats, Chunk } from '@vite-bundle-explorer/shared';
import { type WebpackPluginInstance } from 'webpack';

export function statsPlugin(): WebpackPluginInstance {
  return {
    apply(compiler): void {
      compiler.hooks.done.tap('StatsPlugin', (stats) => {
        const jsonStats = stats.toJson();

        const edges = new Set<string>();

        const moduleFileNames: string[] = [];
        for (const mod of jsonStats.modules ?? []) {
          if (mod.name && !moduleFileNames.includes(mod.name)) {
            moduleFileNames.push(mod.name);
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
            const index = moduleFileNames.indexOf(mod.name?.toString() ?? '');
            if (index !== -1) {
              c.modules.push({ fileNameIndex: index, renderedLength: mod.size ?? 0 });
            }

            const sources = mod.reasons
              ?.map((r) => r.moduleName)
              .map((n) => moduleFileNames.indexOf(n ?? ''))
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
        console.log(buildStats);
      });
    },
  };
}
