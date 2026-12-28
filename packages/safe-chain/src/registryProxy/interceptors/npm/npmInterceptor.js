import { getNpmCustomRegistries, skipMinimumPackageAge } from "../../../config/settings.js";
import { isMalwarePackage } from "../../../scanning/audit/index.js";
import { interceptRequests } from "../interceptorBuilder.js";
import {
  isPackageInfoUrl,
  modifyNpmInfoRequestHeaders,
  modifyNpmInfoResponse,
} from "./modifyNpmInfo.js";
import { parseNpmPackageUrl as parseNpmTarballUrl } from "./parseNpmPackageUrl.js";
import { openMinimumPackageAgeChecker } from "../minimumPackageAgeChecker.js";
import { getHeaderValueAsString } from "../../http-utils.js";
import { ui } from "../../../environment/userInteraction.js";
import { areHostnamesEqual } from "../../hostUtils.js";

const knownJsRegistries = [
  "registry.npmjs.org",
  "registry.yarnpkg.com",
  "registry.npmjs.com",
];

/**
 * @param {string} url
 * @returns {boolean}
 */
function isPublicJsRegistryUrl(url) {
  try {
    const hostname = new URL(url).hostname;
    return knownJsRegistries.some((registry) =>
      areHostnamesEqual(hostname, registry)
    );
  } catch {
    return false;
  }
}

/**
 * @param {string} url
 * @returns {import("../interceptorBuilder.js").Interceptor | undefined}
 */
export function npmInterceptorForUrl(url) {
  const registry = [...knownJsRegistries, ...getNpmCustomRegistries()].find(
    (reg) => url.includes(reg)
  );

  if (registry) {
    return buildNpmInterceptor(registry);
  }

  return undefined;
}

/**
 * @param {string} registry
 * @returns {import("../interceptorBuilder.js").Interceptor}
 */
function buildNpmInterceptor(registry) {

  return interceptRequests(async (reqContext) => {
    const { packageName, version } = parseNpmTarballUrl(
      reqContext.targetUrl,
      registry
    );   

    if (await isMalwarePackage(packageName, version)) {
      reqContext.blockMalware(packageName, version);
      return;
    }

    if (skipMinimumPackageAge()) {
      // Bail out before opening any minimum-age database: when the check is
      // globally disabled there is nothing further to look up.
      return;
    }

    const isTarballRequest = packageName !== undefined;
    const isPackageInfoRequest = !isTarballRequest && isPackageInfoUrl(reqContext.targetUrl);

    // Check isTarballRequest first: isPackageInfoUrl doesn't decode the URL, so it
    // mistakes tarball URLs with an encoded "/-/" and ".tgz" for metadata.
    if (isPackageInfoRequest) {
      const checker = await openMinimumPackageAgeChecker();
      reqContext.modifyRequestHeaders(modifyNpmInfoRequestHeaders);
      reqContext.modifyBody((body, headers) =>
        modifyNpmInfoResponse(body, headers, checker)
      );
      return;
    }

    // For tarball requests the metadata check above is skipped, so we check the
    // new packages list as a fallback (covers e.g. frozen-lockfile installs).
    if (packageName && version) {
      const checker = await openMinimumPackageAgeChecker();

      if (checker.isPackageExempt(packageName)) {
        return;
      }

      if (checker.isTooNewByFeed(packageName, version)) {
        ui.writeVerbose(
          `Safe-chain: blocking based on entry for ${packageName}@${version} in too recent releases feed.`
        );
        reqContext.blockMinimumAgeRequest(
          packageName,
          version,
          `Forbidden - blocked by safe-chain direct download minimum package age (${packageName}@${version})`
        );
      }

      // Public npm tarballs include Last-Modified headers, which provide a
      // release-date fallback when the cached new-packages feed has no entry.
      if (isPublicJsRegistryUrl(reqContext.targetUrl)) {
        reqContext.blockOnResponseHeaders((statusCode, headers) => {
          if (statusCode < 200 || statusCode >= 300) {
            return undefined;
          }

          const lastModified = getHeaderValueAsString(headers, "last-modified");
          if (!lastModified || Number.isNaN(new Date(lastModified).getTime())) {
            ui.writeVerbose(
              `Safe-chain: Missing or invalid Last-Modified for ${packageName}@${version} at ${reqContext.targetUrl}, allowing download`
            );
            return undefined;
          }

          if (checker.isTooNewByReleaseDate(packageName, version, lastModified)) {
            ui.writeVerbose(
              `Safe-chain: blocking based on too recent Last-Modified header for ${packageName}@${version}.`
            );
            return {
              packageName,
              version,
              message: `Forbidden - blocked by safe-chain direct download minimum package age (${packageName}@${version})`,
            };
          }

          return undefined;
        });
      }
    }
  });
}
