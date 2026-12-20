import { isDependency } from '@vite-bundle-explorer/shared';

// the workspace dependency resolves (through the pnpm symlink) to a package
// directory outside the fixture package, exercising sibling-path relativization
export const importedFromSibling = isDependency('node_modules/foo/index.js');
