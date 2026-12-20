import { isAbsolute, relative } from 'node:path';

export function toRelativeModulePath(root: string, modulePath: string): string {
  // accept rollup-style virtual modules
  if (modulePath.startsWith('\u0000')) {
    return modulePath.replaceAll('\u0000', '');
  }

  if (!isAbsolute(modulePath)) {
    return modulePath;
  }

  return relative(root, modulePath);
}
