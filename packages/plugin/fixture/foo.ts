import bar from './bar.ts';
import { baz } from './baz.ts';
// @ts-expect-error cjs module
import { foz } from './legacy.cjs';

export function foo() {
  return bar() + baz() + foz;
}
