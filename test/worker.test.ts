import { env, SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

async function clearBucket(): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await env.BUCKET.list({ cursor, limit: 1000 });
    await Promise.all(listed.objects.map((object) => env.BUCKET.delete(object.key)));
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

async function upload(key: string, body: string, type = "text/html"): Promise<Response> {
  const form = new FormData();
  form.set("key", key);
  form.set("file", new File([body], key.split("/").at(-1) ?? "file.html", { type }));
  return SELF.fetch("https://memo.test/api/objects", { method: "POST", body: form });
}

describe("html-memo worker", () => {
  beforeEach(async () => {
    await clearBucket();
  });

  it("returns health", async () => {
    const response = await SELF.fetch("https://memo.test/api/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("lists an empty bucket", async () => {
    const response = await SELF.fetch("https://memo.test/api/objects");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { objects: unknown[] };
    expect(body.objects).toEqual([]);
  });

  it("uploads, lists, serves, and deletes html", async () => {
    const created = await upload("notes/hello.html", "<h1>hello</h1>");
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { key: string; viewPath: string };
    expect(createdBody.viewPath).toBe("/v/notes/hello.html");

    const listed = await SELF.fetch("https://memo.test/api/objects");
    const listBody = (await listed.json()) as { objects: Array<{ key: string }> };
    expect(listBody.objects.map((object) => object.key)).toContain("notes/hello.html");

    const served = await SELF.fetch("https://memo.test/v/notes/hello.html");
    expect(served.status).toBe(200);
    expect(served.headers.get("Content-Type")).toMatch(/text\/html/);
    expect(await served.text()).toBe("<h1>hello</h1>");

    const deleted = await SELF.fetch(
      `https://memo.test/api/objects?key=${encodeURIComponent("notes/hello.html")}`,
      { method: "DELETE" },
    );
    expect(deleted.status).toBe(200);

    const missing = await SELF.fetch("https://memo.test/v/notes/hello.html");
    expect(missing.status).toBe(404);
  });

  it("serves index.html for directory paths", async () => {
    await upload("notes/index.html", "<p>index</p>");
    const response = await SELF.fetch("https://memo.test/v/notes/");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<p>index</p>");
  });

  it("rejects path traversal on upload", async () => {
    const response = await upload("../secret.html", "<p>no</p>");
    expect(response.status).toBe(400);
  });

  it("serves the admin page", async () => {
    const response = await SELF.fetch("https://memo.test/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("管理画面");
  });
});
