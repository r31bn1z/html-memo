import { Hono } from "hono";
import type { Context } from "hono";
import { contentTypeFor } from "./mime";
import { encodeKeyPath, normalizeKey, viewPathToKey } from "./keys";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const LIST_LIMIT = 100;

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));

app.get("/api/me", (c) => {
  const email = c.req.header("Cf-Access-Authenticated-User-Email") ?? null;
  return c.json({
    email,
    authenticatedByAccess: Boolean(email),
  });
});

app.get("/api/objects", async (c) => {
  const prefixParam = c.req.query("prefix") ?? "";
  const prefix = prefixParam.length > 0 ? normalizeKey(prefixParam) : "";
  if (prefix === null) {
    return c.json({ error: "prefix が不正です" }, 400);
  }

  const cursor = c.req.query("cursor") ?? undefined;
  const listed = await c.env.BUCKET.list({
    prefix,
    cursor,
    limit: LIST_LIMIT,
  });

  return c.json({
    objects: listed.objects.map((object) => ({
      key: object.key,
      size: object.size,
      uploaded: object.uploaded.toISOString(),
    })),
    truncated: listed.truncated,
    cursor: listed.truncated ? listed.cursor : undefined,
  });
});

app.post("/api/objects", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return c.json({ error: "file が必要です" }, 400);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return c.json({ error: "ファイルが大きすぎます（最大 10MB）" }, 413);
  }

  const requestedKey = form.get("key");
  const rawKey =
    typeof requestedKey === "string" && requestedKey.trim().length > 0
      ? requestedKey
      : file.name;
  const key = normalizeKey(rawKey);
  if (key === null) {
    return c.json({ error: "保存名が不正です" }, 400);
  }

  const contentType = contentTypeFor(key, file.type);
  await c.env.BUCKET.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType },
  });

  return c.json({ key, size: file.size, viewPath: `/v/${encodeKeyPath(key)}` }, 201);
});

app.delete("/api/objects", async (c) => {
  const rawKey = c.req.query("key");
  if (rawKey === undefined || rawKey.length === 0) {
    return c.json({ error: "key が必要です" }, 400);
  }
  const key = normalizeKey(rawKey);
  if (key === null) {
    return c.json({ error: "key が不正です" }, 400);
  }

  await c.env.BUCKET.delete(key);
  return c.json({ ok: true, key });
});

app.get("/v", (c) => serveObject(c));
app.get("/v/", (c) => serveObject(c));
app.get("/v/*", (c) => serveObject(c));

async function serveObject(c: Context<{ Bindings: Env }>): Promise<Response> {
  const key = viewPathToKey(c.req.path);
  if (key === null) {
    return Response.json({ error: "パスが不正です" }, { status: 400 });
  }

  const object = await c.env.BUCKET.get(key);
  if (object === null) {
    return new Response("Not Found", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", contentTypeFor(key));
  }
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "private, no-cache");
  return new Response(object.body, { headers });
}

export default app;
