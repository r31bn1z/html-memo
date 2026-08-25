const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  txt: "text/plain; charset=utf-8",
  woff2: "font/woff2",
};

export function contentTypeFor(key: string, fallback?: string | null): string {
  if (fallback && fallback.length > 0 && fallback !== "application/octet-stream") {
    return fallback;
  }
  const dot = key.lastIndexOf(".");
  if (dot === -1) {
    return "application/octet-stream";
  }
  const ext = key.slice(dot + 1).toLowerCase();
  return TYPES[ext] ?? "application/octet-stream";
}
