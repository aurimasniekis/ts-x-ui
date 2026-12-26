/**
 * A server with a strict Content-Security-Policy allows style elements only
 * with the page's nonce, given in <meta name="csp-nonce">. Libraries that
 * create them while running (react-remove-scroll under Radix, CodeMirror) get
 * it from here. This module has to run before them, so import
 * '@aurimasniekis/ts-x-ui/application' (or this) first.
 */
export const cspNonce: string | undefined = typeof document === 'undefined' ? undefined : document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content || undefined

if (cspNonce) (globalThis as { __webpack_nonce__?: string }).__webpack_nonce__ = cspNonce
