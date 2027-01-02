import { flushSync } from 'react-dom';
// run a state change as a cross-fade/morph where supported
export const vt = (fn) => (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(() => flushSync(fn)) : fn());
