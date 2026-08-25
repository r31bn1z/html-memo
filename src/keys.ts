const KEY_MAX_LENGTH = 512;
const KEY_PATTERN = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._\-/]+$/;

export function normalizeKey(raw: string): string | null {
  const key = raw.trim().replace(/^\/+/u, "").replace(/\/{2,}/gu, "/");
  if (key.length === 0 || key.length > KEY_MAX_LENGTH) {
    return null;
  }
  if (key.includes("\0") || !KEY_PATTERN.test(key)) {
    return null;
  }
  return key;
}

export function viewPathToKey(pathname: string): string | null {
  const suffix = pathname.startsWith("/v/")
    ? pathname.slice("/v/".length)
    : pathname === "/v"
      ? ""
      : null;
  if (suffix === null) {
    return null;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(suffix);
  } catch {
    return null;
  }

  const withIndex = !decoded || decoded.endsWith("/") ? `${decoded}index.html` : decoded;
  return normalizeKey(withIndex);
}

export function encodeKeyPath(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}
