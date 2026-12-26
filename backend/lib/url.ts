/** Shared URL checks for server config. Errors name the variable only; URLs may hold keys. */

export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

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

export function requireSecureUrl(name: string, raw: string, allowLocalHttp = true): string {
  if (!raw || !isSecureUrl(raw, allowLocalHttp)) {
    throw new Error(`${name} must be an https:// URL (http:// is allowed only for localhost)`);
  }
  return raw;
}

/** Reads an optional env URL and falls back to a known HTTPS default. */
export function secureEnvUrl(name: string, fallback: string, allowLocalHttp = true): string {
  const raw = process.env[name]?.trim();
  return requireSecureUrl(name, raw || fallback, allowLocalHttp);
}
