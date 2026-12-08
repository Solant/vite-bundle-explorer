import { resolve } from 'node:path';
import { statsPlugin } from '@vite-bundle-explorer/plugin/webpack';

export default {
  mode: 'production',
  target: 'node',
  entry: './src/index.js',
  output: {
    path: resolve('dist-webpack'),
    filename: 'index.cjs',
    library: { type: 'commonjs2' },
  },
  optimization: {
    minimize: false,
  },
  plugins: [statsPlugin({
    reportDirectoryName: 'bundle-report-webpack',
    emitHtml: false,
    emitJson: true,
  })],
};
