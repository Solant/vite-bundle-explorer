import { expect, it } from 'vitest';

import { toRelativeModulePath } from './module-path';

it('relativizes absolute paths under the root', () => {
  expect(toRelativeModulePath('/proj', '/proj/src/index.ts')).toBe('src/index.ts');
});

it('relativizes sibling paths outside the root', () => {
  expect(toRelativeModulePath('/proj/packages/app', '/proj/packages/shared/src/index.ts'))
    .toBe('../shared/src/index.ts');
});

it('keeps relative and non-path names untouched', () => {
  expect(toRelativeModulePath('/proj', '../shared/src/index.ts')).toBe('../shared/src/index.ts');
  expect(toRelativeModulePath('/proj', 'node:fs')).toBe('node:fs');
  const runtime = 'webpack/runtime/hasOwnProperty shorthand';
  expect(toRelativeModulePath('/proj', runtime)).toBe(runtime);
});

it('strips null chars from virtual ids without relativizing them', () => {
  expect(toRelativeModulePath('/proj', '\u0000/virtual/module')).toBe('/virtual/module');
});
