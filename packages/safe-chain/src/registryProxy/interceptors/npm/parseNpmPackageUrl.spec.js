import { describe, it } from "node:test";
import assert from "node:assert";
import { parseNpmPackageUrl } from "./parseNpmPackageUrl.js";

describe("parse npm package url", () => {
    it("parses a simple tarball download from url", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org/dummy-package/-/dummy-package-1.0.0.tgz", "registry.npmjs.org");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

    it("parses pre-release versions", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org/dummy-package/-/dummy-package-1.0.0-pre.1.tgz", "registry.npmjs.org");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0-pre.1");
    });

    it("parses scoped packages", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org/@aikidosec/dummy-package/-/dummy-package-1.0.0-pre.1.tgz", "registry.npmjs.org");

        assert.equal(result.packageName, "@aikidosec/dummy-package");
        assert.equal(result.version, "1.0.0-pre.1");
    });

    it("parses a packages from a custom registry", () => {
        const result = parseNpmPackageUrl("https://example.com/dummy-package/-/dummy-package-1.0.0.tgz", "example.com");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

    it("parses a packages from a custom registry with a path prefix", () => {
        const result = parseNpmPackageUrl("https://example.com/api/dummy-package/-/dummy-package-1.0.0.tgz", "example.com/api");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

    it("parses packages from a url ending with '.'", () => {
        // A trailing dot is a legal fully qualified DNS name:
        // registry.npmjs.org. and registry.npmjs.org resolve to the same host and serve byte-identical tarballs.
        const result = parseNpmPackageUrl("https://registry.npmjs.org./dummy-package/-/dummy-package-1.0.0.tgz", "registry.npmjs.org");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

   it("parses packages from a url with double slash '//'", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org//dummy-package/-/dummy-package-1.0.0.tgz", "registry.npmjs.org");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

    it("parses packages when the configured registry has a trailing '.'", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org/dummy-package/-/dummy-package-1.0.0.tgz", "registry.npmjs.org.");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

    it("parses packages when the configured registry has a different case", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org/dummy-package/-/dummy-package-1.0.0.tgz", "Registry.NpmJS.org");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

    it("parses packages from a url ending with '.' against a registry with a path prefix", () => {
        const result = parseNpmPackageUrl("https://example.com./api/dummy-package/-/dummy-package-1.0.0.tgz", "example.com/api");

        assert.equal(result.packageName, "dummy-package");
        assert.equal(result.version, "1.0.0");
    });

    // Non-canonical paths that the public registries serve as the same tarball
    [
        ["/lodash//-/lodash-4.17.21.tgz", "lodash", "4.17.21"],
        ["/lodash/-//lodash-4.17.21.tgz", "lodash", "4.17.21"],
        ["/lodash/-/lodash-4.17.21.tg%7a", "lodash", "4.17.21"],
        ["/lodash/-/lodash-4.17.21%2etgz", "lodash", "4.17.21"],
        ["/lodash%2f-%2flodash-4.17.21.tgz", "lodash", "4.17.21"],
        ["/lodash/%2d/lodash-4.17.21.tgz", "lodash", "4.17.21"],
        ["/@types//ms/-/ms-2.1.0.tgz", "@types/ms", "2.1.0"],
        ["/@types%2fms/-/ms-2.1.0.tgz", "@types/ms", "2.1.0"],
    ].forEach(([path, packageName, version]) => {
        it(`parses the non-canonical path ${path}`, () => {
            const result = parseNpmPackageUrl(`https://registry.npmjs.org${path}`, "registry.npmjs.org");

            assert.deepStrictEqual(result, { packageName, version });
        });
    });

    it("parses the package named '-'", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org/-/-/--0.0.1-security.1.tgz", "registry.npmjs.org");

        assert.deepStrictEqual(result, { packageName: "-", version: "0.0.1-security.1" });
    });

    it("parses a scoped package named '-'", () => {
        const result = parseNpmPackageUrl("https://registry.npmjs.org/@scope/-/-/--1.0.0.tgz", "registry.npmjs.org");

        assert.deepStrictEqual(result, { packageName: "@scope/-", version: "1.0.0" });
    });

    [
        ["https://example.com//api//npm/lodash/-/lodash-4.17.21.tgz", "example.com/api/npm"],
        ["https://example.com/api/npm//lodash/-/lodash-4.17.21.tgz", "example.com/api/npm"],
        ["https://example.com/api/npm/lodash/-/lodash-4.17.21.tgz", "example.com//api//npm/"],
        ["https://example.com/api%2fnpm/lodash/-/lodash-4.17.21.tgz", "example.com/api/npm"],
        ["https://example.com/lodash/-/lodash-4.17.21.tgz", "example.com/"],
        ["https://example.com:8443/api/lodash/-/lodash-4.17.21.tgz", "Example.com:8443/api"],
        ["https://example.com/my%20repo/lodash/-/lodash-4.17.21.tgz", "example.com/my%20repo"],
        ["https://example.com/my%20repo/lodash/-/lodash-4.17.21.tgz", "example.com/my repo"],
        ["https://example.com/100%25/lodash/-/lodash-4.17.21.tgz", "example.com/100%"],
    ].forEach(([url, registry]) => {
        it(`parses ${url} from the registry ${registry}`, () => {
            const result = parseNpmPackageUrl(url, registry);

            assert.deepStrictEqual(result, { packageName: "lodash", version: "4.17.21" });
        });
    });

    [
        ["https://example.com/api-other/lodash/-/lodash-4.17.21.tgz", "example.com/api"],
        ["https://example.com/API/lodash/-/lodash-4.17.21.tgz", "example.com/api"],
        ["https://example.com:8443/lodash/-/lodash-4.17.21.tgz", "example.com"],
        ["https://registry.npmjs.org/lodash/-/lodash-4.17.21.TGZ", "registry.npmjs.org"],
        ["https://registry.npmjs.org/lodash/-/lodash-4.17.21%252etgz", "registry.npmjs.org"],
        ["https://registry.npmjs.org/lodash%ZZ", "registry.npmjs.org"],
    ].forEach(([url, registry]) => {
        it(`does not parse ${url} from the registry ${registry}`, () => {
            const result = parseNpmPackageUrl(url, registry);

            assert.deepStrictEqual(result, { packageName: undefined, version: undefined });
        });
    });

    [
        "/lodash%ZZ/-/lodash-4.17.21.tgz",
        "/lodash/-/lodash-4.17.21%.tgz",
        "/lodash%ff/-/lodash-4.17.21.tg%7a",
    ].forEach((path) => {
        it(`throws on the tarball path with a malformed escape ${path}`, () => {
            assert.throws(
                () => parseNpmPackageUrl(`https://registry.npmjs.org${path}`, "registry.npmjs.org"),
                URIError
            );
        });
    });
});
