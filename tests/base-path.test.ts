import assert from "node:assert/strict";
import { describe, it } from "node:test";

delete process.env.NEXT_PUBLIC_BASE_PATH;
const { APP_BASE_PATH, apiUrl, stripBasePath } = await import("../src/lib/base-path");

describe("base-path", () => {
  it("defaults APP_BASE_PATH to /convinimate and prefixes API URLs cleanly", () => {
    assert.equal(APP_BASE_PATH, "/convinimate");
    assert.equal(apiUrl("/api/owner/auth"), "/convinimate/api/owner/auth");
    assert.equal(apiUrl("api/briefings/today"), "/convinimate/api/briefings/today");
  });

  it("strips basePath cleanly from browser pathnames", () => {
    assert.equal(stripBasePath("/convinimate"), "/");
    assert.equal(stripBasePath("/convinimate/"), "/");
    assert.equal(stripBasePath("/convinimate/guide"), "/guide");
    assert.equal(stripBasePath("/convinimate/s/wirye-gwell"), "/s/wirye-gwell");
    assert.equal(stripBasePath("/s/wirye-gwell"), "/s/wirye-gwell");
  });
});
