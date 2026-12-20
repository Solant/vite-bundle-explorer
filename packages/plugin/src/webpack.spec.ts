import { readFile } from 'node:fs/promises';
import { resolve as resolvePath } from 'node:path';
import { gzipSync } from 'node:zlib';

import type { BuildStats } from '@vite-bundle-explorer/shared';
import webpack from 'webpack';
import { expect, it } from 'vitest';

import { statsPlugin } from './webpack';

function runWebpack(config: webpack.Configuration): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  webpack(config, (error) => (error ? reject(error) : resolve()));
  return promise;
}

it('should webpack', { timeout: Infinity }, async () => {
  await runWebpack({
    entry: './fixture/index.ts',
    mode: 'development',
    resolve: { extensions: ['.ts'] },
    output: { path: resolvePath('dist-webpack') },
    plugins: [
      statsPlugin({
        reportDirectoryName: 'bundle-report-webpack',
        emitHtml: false,
        emitJson: true,
      }),
    ],
  });
});

// production concatenates the fixture modules into "fixture/index.ts + 3 modules",
// so the edges below are only visible through the nested module list; the stats
// preset must also not affect what the plugin manages to extract
it('should report edges of modules concatenated in production', { timeout: Infinity }, async () => {
  const reportDirectoryName = 'bundle-report-webpack-prod';
  await runWebpack({
    entry: {
      main: './fixture/index.ts',
      builtin: './fixture/builtin.ts',
      sibling: './fixture/sibling.ts',
    },
    mode: 'production',
    // externalizes node builtins as external node-commonjs "<name>" modules
    target: 'node',
    output: {
      path: resolvePath('dist-webpack'),
      // keeps the entry exports alive, otherwise production tree-shakes the whole fixture
      library: { type: 'commonjs2' },
    },
    plugins: [
      statsPlugin({
        reportDirectoryName,
        emitHtml: false,
        emitJson: true,
      }),
    ],
  });

  const stats: BuildStats = JSON.parse(
    await readFile(`${reportDirectoryName}/stats.json`, 'utf8'),
  );
  const names = stats.moduleFileNames;
  // module names are unified across bundlers to paths relative to the project root
  expect(names.filter((n) => n.startsWith('/'))).toHaveLength(0);
  expect(names).toContain('../shared/src/index.ts');

  expect(stats.entryPoints).toHaveLength(3);
  expect(stats.entryPoints).toContain('fixture/index.ts');
  expect(stats.entryPoints).toContain('fixture/builtin.ts');
  expect(stats.entryPoints).toContain('fixture/sibling.ts');
  const edges = stats.importGraph.edges.map(([source, target]) => [names[source], names[target]]);
  function hasEdge(source: string, target: string): boolean {
    return edges.some(([from, to]) => from.endsWith(source) && to.endsWith(target));
  }
  // the entry imports nothing else: edges from it to deeper modules would be
  // concatenation-delegate artifacts, not real imports
  expect(edges.filter(([from]) => from === 'fixture/index.ts')).toHaveLength(1);
  expect(hasEdge('fixture/index.ts', 'fixture/legacy.cjs')).toBe(false);
  expect(hasEdge('fixture/index.ts', 'fixture/foo.ts')).toBe(true);
  expect(hasEdge('fixture/foo.ts', 'fixture/bar.ts')).toBe(true);
  expect(hasEdge('fixture/foo.ts', 'fixture/baz.ts')).toBe(true);
  expect(hasEdge('fixture/foo.ts', 'fixture/legacy.cjs')).toBe(true);
  expect(hasEdge('fixture/bar.ts', 'fixture/legacy.cjs')).toBe(true);

  const chunk = stats.chunks.find((c) => c.fileName === 'main.js');
  const emitted = await readFile(resolvePath('dist-webpack', 'main.js'));
  expect(chunk?.minifiedLength).toBe(emitted.length);
  expect(chunk?.compressedLength).toBe(gzipSync(emitted).length);

  const listed = (chunk?.modules ?? []).map((m) => names[m.fileNameIndex]);
  for (const file of [
    'index.ts',
    'foo.ts',
    'bar.ts',
    'baz.ts',
    'legacy.cjs',
  ]) {
    expect(listed.filter((n) => n.endsWith(`fixture/${file}`))).toHaveLength(1);
  }
  expect((chunk?.modules ?? []).every((m) => m.renderedLength > 0)).toBe(true);

  expect(hasEdge('fixture/builtin.ts', 'node:util')).toBe(true);
  expect(stats.builtInModules).toEqual([names.indexOf('node:util')]);
  expect(names.filter((n) => n.startsWith('external '))).toHaveLength(0);
});
