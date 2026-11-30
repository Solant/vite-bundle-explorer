// @ts-expect-error cjs module
import { foz } from './legacy.cjs';

export default function bar() {
  return 1 + foz;
}
