import { normalizeHostname } from "../../hostUtils.js";

/**
 * @param {string} path
 * @returns {string[]} The non-empty segments of the path.
 */
function splitPath(path) {
  return path.split("/").filter(Boolean);
}

/**
 * Tells whether a still encoded path is for a tarball. Escapes are decoded one
 * by one so that this never throws: a malformed escape must fail tarball
 * requests, but not other requests.
 * @param {string} pathname
 * @returns {boolean}
 */
function isTarballPath(pathname) {
  const decoded = pathname.replace(/%([0-9a-f]{2})/gi, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
  return splitPath(decoded).at(-1)?.endsWith(".tgz") ?? false;
}

/**
 * Splits a configured registry (`host[:port][/path/prefix]`). Only the host is
 * normalized for case, since paths are case-sensitive.
 * @param {string} registry
 * @returns {{host: string, pathSegments: string[]}}
 */
function parseRegistry(registry) {
  const [host, ...rest] = registry.split("/");
  let path = rest.join("/");
  try {
    path = decodeURIComponent(path);
  } catch {
    // A prefix with a malformed escape is compared as configured.
  }
  return { host: normalizeHostname(host), pathSegments: splitPath(path) };
}

/**
 * @param {string} url
 * @param {string} registry
 * @returns {{packageName: string | undefined, version: string | undefined}}
 */
export function parseNpmPackageUrl(url, registry) {
  let packageName, version;
  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch {
    return { packageName, version };
  }

  if (!registry || !isTarballPath(parsedUrl.pathname)) {
    return { packageName, version };
  }

  const { host: registryHost, pathSegments: prefix } = parseRegistry(registry);
  const hostname = normalizeHostname(parsedUrl.hostname);
  const host = parsedUrl.port ? `${hostname}:${parsedUrl.port}` : hostname;
  if (host !== registryHost) {
    return { packageName, version };
  }

  // Registries decode the path before interpreting it, so all checks must too.
  // This throws on a malformed escape, so that the tarball is not served.
  const pathSegments = splitPath(decodeURIComponent(parsedUrl.pathname));
  if (!prefix.every((segment, index) => segment === pathSegments[index])) {
    return { packageName, version };
  }

  const segments = pathSegments.slice(prefix.length);

  // A package can itself be named "-", so only look for the "-" separator after
  // the name, which takes two segments when scoped and one otherwise.
  const nameLength = segments[0]?.startsWith("@") ? 2 : 1;
  const separatorIndex = segments.indexOf("-", nameLength);
  if (separatorIndex === -1) {
    return { packageName, version };
  }

  packageName = segments.slice(0, separatorIndex).join("/");
  const filename = segments
    .slice(separatorIndex + 1)
    .join("/")
    .slice(0, -4); // Remove .tgz

  // Extract version from filename
  // For scoped packages like @babel/core, the filename is core-7.21.4.tgz
  // For regular packages like lodash, the filename is lodash-4.17.21.tgz
  if (packageName.startsWith("@")) {
    const scopedPackageName = packageName.substring(
      packageName.lastIndexOf("/") + 1
    );
    if (filename.startsWith(scopedPackageName + "-")) {
      version = filename.substring(scopedPackageName.length + 1);
    }
  } else {
    if (filename.startsWith(packageName + "-")) {
      version = filename.substring(packageName.length + 1);
    }
  }

  return { packageName, version };
}
