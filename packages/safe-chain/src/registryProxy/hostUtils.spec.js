import { describe, it } from "node:test";
import assert from "node:assert";
import { areHostnamesEqual, normalizeHostname } from "./hostUtils.js";

describe("host utilities", () => {
  it("compares hostnames without case sensitivity", () => {
    assert.equal(normalizeHostname("Registry.NpmJS.org"), "registry.npmjs.org");
    assert.equal(areHostnamesEqual("Registry.NpmJS.org", "registry.npmjs.org"), true);
  });

  it("treats a single trailing dot as equivalent", () => {
    assert.equal(normalizeHostname("registry.npmjs.org."), "registry.npmjs.org");
    assert.equal(areHostnamesEqual("registry.npmjs.org.", "registry.npmjs.org"), true);
  });

  it("does not equate different hostnames", () => {
    assert.equal(areHostnamesEqual("registry.npmjs.org", "registry.yarnpkg.com"), false);
  });
});
