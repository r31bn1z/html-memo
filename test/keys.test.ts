import { describe, expect, it } from "vitest";
import { encodeKeyPath, normalizeKey, viewPathToKey } from "../src/keys";
import { contentTypeFor } from "../src/mime";

describe("normalizeKey", () => {
  it("accepts nested html paths", () => {
    expect(normalizeKey("/notes/hello.html")).toBe("notes/hello.html");
  });

  it("rejects traversal and empty values", () => {
    expect(normalizeKey("")).toBeNull();
    expect(normalizeKey("../secret.html")).toBeNull();
    expect(normalizeKey("a/../b.html")).toBeNull();
    expect(normalizeKey("ok/../../x.html")).toBeNull();
  });
});

describe("viewPathToKey", () => {
  it("maps /v/ and encoded paths", () => {
    expect(viewPathToKey("/v/")).toBe("index.html");
    expect(viewPathToKey("/v/notes/")).toBe("notes/index.html");
    expect(viewPathToKey("/v/notes/hi.html")).toBe("notes/hi.html");
  });
});

describe("encodeKeyPath", () => {
  it("encodes each segment", () => {
    expect(encodeKeyPath("notes/a b.html")).toBe("notes/a%20b.html");
  });
});

describe("contentTypeFor", () => {
  it("prefers explicit type then extension", () => {
    expect(contentTypeFor("a.html", "text/html")).toBe("text/html");
    expect(contentTypeFor("a.html")).toBe("text/html; charset=utf-8");
    expect(contentTypeFor("a.bin")).toBe("application/octet-stream");
  });
});
