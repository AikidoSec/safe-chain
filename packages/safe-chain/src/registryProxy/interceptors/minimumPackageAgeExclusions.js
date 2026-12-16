import { getMinimumPackageAgeExclusions, getEcoSystem, ECOSYSTEM_PY } from "../../config/settings.js";
import {
  getEquivalentPackageNames,
  normalizePipPackageName,
} from "../../scanning/packageNameVariants.js";

/**
 * Checks if a package name matches an exclusion pattern.
 * Supports trailing wildcard (*) for prefix matching.
 * @param {string} packageName
 * @param {string} pattern
 * @returns {boolean}
 */
export function matchesExclusionPattern(packageName, pattern) {
  if (pattern.endsWith("/*")) {
    return packageName.startsWith(pattern.slice(0, -1));
  }
  return packageName === pattern;
}

/**
 * @param {string | undefined} packageName
 * @returns {boolean}
 */
export function isExcludedFromMinimumPackageAge(packageName) {
  if (!packageName) {
    return false;
  }

  const exclusions = getMinimumPackageAgeExclusions();
  const ecosystem = getEcoSystem();

  if (ecosystem === ECOSYSTEM_PY) {
    // PyPI names are case-insensitive and treat runs of `-`, `_` and `.` as the same
    // (PEP 503), so "PyYAML" in the exclusions has to match a request for "pyyaml".
    const normalizedName = normalizePipPackageName(packageName);
    return exclusions.some((pattern) =>
      matchesExclusionPattern(normalizedName, normalizePipPackageName(pattern))
    );
  }

  const candidateNames = getEquivalentPackageNames(packageName, ecosystem);

  return exclusions.some((pattern) =>
    candidateNames.some((name) => matchesExclusionPattern(name, pattern))
  );
}
