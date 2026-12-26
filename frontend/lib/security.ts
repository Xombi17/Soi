/** URL safety and CSP helpers shared by next.config.ts and the API client. */

export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

/** HTTPS always passes; http:// passes only for localhost when allowed. */
export function isSecureUrl(raw: string, allowLocalHttp = true): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  return allowLocalHttp && url.protocol === "http:" && isLocalHost(url.hostname);
}

/** Fails the build/start with the variable name only, never echoing a URL that may hold a key. */
export function requireSecureUrl(name: string, raw: string, allowLocalHttp = true): string {
  if (!raw || !isSecureUrl(raw, allowLocalHttp)) {
    throw new Error(`${name} must be an https:// URL (http:// is allowed only for localhost)`);
  }
  return raw;
}

function originOf(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" || (url.protocol === "http:" && isLocalHost(url.hostname))) return url.origin;
  } catch {
    // Ignore malformed optional values here; requireSecureUrl validates the required ones.
  }
  return undefined;
}

const CONNECT_SRC = [
  "'self'",
  "https://sepolia.optimism.io",
  "https://optimism-sepolia-rpc.publicnode.com",
  "https://sepolia-rollup.arbitrum.io",
  "https://arbitrum-sepolia-rpc.publicnode.com",
  "https://ethereum-sepolia-rpc.publicnode.com",
  "wss://optimism-sepolia-rpc.publicnode.com",
  "wss://arbitrum-sepolia-rpc.publicnode.com",
  "https://iris-api-sandbox.circle.com",
  "https://*.googleapis.com",
  "https://*.google.com",
  "https://*.firebaseapp.com",
  "https://*.firebaseio.com",
  "https://*.walletconnect.com",
  "https://*.walletconnect.org",
  "wss://*.walletconnect.com",
  "wss://*.walletconnect.org",
  "https://*.web3modal.org",
  "https://*.web3modal.com",
  "https://*.reown.com",
  // MetaMask Connect relay to the phone app.
  "wss://mm-sdk-relay.api.cx.metamask.io",
];

const IMG_SRC = [
  "'self'",
  "data:",
  "blob:",
  "https://assets.labsapis.com",
  "https://*.walletconnect.com",
  "https://*.walletconnect.org",
  "https://*.web3modal.org",
  "https://*.reown.com",
];

const FRAME_SRC = [
  "'self'",
  "https://*.walletconnect.com",
  "https://*.walletconnect.org",
  "https://*.firebaseapp.com",
  "https://accounts.google.com",
];

/**
 * Frontend CSP. Script styles need 'unsafe-inline' because Next.js static pages ship inline
 * bootstrap scripts/styles; all other sources are allowlisted. Revisit nonce-based script-src
 * before production. Extra origins can be supplied for API/RPC env URLs.
 */
export function contentSecurityPolicy(env: Record<string, string | undefined> = process.env): string {
  const connect = new Set(CONNECT_SRC);
  for (const key of ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_ETHEREUM_SEPOLIA_RPC_URL"]) {
    const origin = originOf(env[key]);
    if (origin) connect.add(origin);
  }
  const dev = env.NODE_ENV !== "production";
  // apis.google.com: Firebase signInWithPopup loads its gapi script from there.
  const script = ["'self'", "'unsafe-inline'", "https://apis.google.com", ...(dev ? ["'unsafe-eval'"] : [])].join(" ");
  return [
    "default-src 'self'",
    `script-src ${script}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${IMG_SRC.join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${[...connect].join(" ")}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    `frame-src ${FRAME_SRC.join(" ")}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
