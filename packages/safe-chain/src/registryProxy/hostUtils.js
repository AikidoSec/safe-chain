/**
 * Normalize a hostname for DNS-equivalent comparisons.
 * @param {string} hostname
 * @returns {string}
 */
export function normalizeHostname(hostname) {
  const lower = hostname.toLowerCase();
  return lower.endsWith(".") ? lower.slice(0, -1) : lower;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function areHostnamesEqual(a, b) {
  return normalizeHostname(a) === normalizeHostname(b);
}
