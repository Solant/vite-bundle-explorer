import { resolve as resolvePath } from 'node:path';

import webpack from 'webpack';
import { it } from 'vitest';

import { statsPlugin } from './webpack';

it('should webpack', { timeout: Infinity }, async () => {
  const { promise, resolve, reject } = Promise.withResolvers<void>();

  webpack(
    {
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
    },
    (error) => (error ? reject(error) : resolve()),
  );

  await promise;
});
