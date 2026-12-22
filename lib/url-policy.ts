const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Integration URLs carry credentials, so remote endpoints must use HTTPS.
 * Plain HTTP is only allowed for local model servers / local webhook testing.
 */
export function isAllowedIntegrationUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return false;
    if (url.protocol === "https:") return true;
    if (url.protocol === "http:") return LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
    return false;
  } catch {
    return false;
  }
}

export function isHttpUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
