import bar from './bar.ts';
import { baz } from './baz.ts';

export function foo() {
  return bar() + baz();
}
