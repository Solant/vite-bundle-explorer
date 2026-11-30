import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: [
    './src/stats-plugin.ts',
    './src/esbuild.ts',
    './src/webpack.ts',
  ],
  outDir: 'dist',
  deps: {
    neverBundle: [
      'vite',
      'esbuild',
      'webpack',
    ],
    alwaysBundle: ['@vite-bundle-explorer/shared'],
  },
  format: ['esm'],
});
