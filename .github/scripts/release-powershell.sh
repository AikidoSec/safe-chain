#!/usr/bin/env bash
# Pin the installer and verify the signer handoff before GitHub upload.
# shellcheck disable=SC2016
set -euo pipefail

mode=${1:?Expected pin, verify-bump or download}
version=${2:?Expected a release tag}
assets=${3:?Expected the release assets directory}
installer=install-scripts/install-safe-chain.ps1
[[ "$version" =~ ^v?[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9][A-Za-z0-9.+-]*)?$ ]] || exit 1

case "$mode" in
  pin|verify-bump)
    expected=("\$ReleaseVersion = \"$version\"")
    for platform in macos-x64 macos-arm64 linux-x64 linux-arm64 linuxstatic-x64 linuxstatic-arm64 win-x64 win-arm64; do
      file="safe-chain-$platform"
      [[ "$platform" != win-* ]] || file+=.exe
      digest=$(sha256sum "$assets/$file" | cut -d' ' -f1)
      variable=$(printf '%s' "$platform" | tr '[:lower:]-' '[:upper:]_')
      expected+=("\$SHA256_$variable = \"$digest\"")
    done
    edits=()
    for line in "${expected[@]}"; do
      field=${line%% = *}
      edits+=(-e "s|^\\$field = \"[^\"]*\"$|$line|")
    done
    if [[ "$mode" == pin ]]; then
      sed "${edits[@]}" "$installer" > "$installer.tmp"
      mv "$installer.tmp" "$installer"
    elif ! git show "HEAD^1:$installer" | sed "${edits[@]}" | cmp -s "$installer" -; then
      echo 'The merged installer must match its parent with only the release version and binary checksums updated.' >&2
      exit 1
    fi
    for line in "${expected[@]}"; do
      grep -Fxq "$line" "$installer" || {
        echo "Merged installer does not match the build: ${line%% = *}" >&2
        exit 1
      }
    done
    ;;
  download)
    : "${MERGE_SHA:?}" "${PR_NUMBER:?}" "${GITHUB_REPOSITORY:?}"
    base=https://static-signed-binaries.aikido.dev
    tmp=$(mktemp -d)
    trap 'rm -r -- "$tmp"' EXIT
    attempts=0
    until curl -fsSL --connect-timeout 10 --max-time 30 -o "$tmp/manifest.json" "$base/safe-chain/$version/manifest.json"; do
      attempts=$(( attempts + 1 ))
      if (( attempts >= 20 )); then
        echo "No signing manifest for $version (PR #$PR_NUMBER). Check Sign Safe Chain scripts and rerun this job." >&2
        exit 1
      fi
      sleep 60
    done

    jq -e --arg repo "$GITHUB_REPOSITORY" --arg tag "$version" --arg sha "$MERGE_SHA" --arg pr "$PR_NUMBER" '
      .repo == $repo and .tag == $tag and .merge_sha == $sha and (.pull_request | tostring) == $pr and
      (.endpoint_version | test("^v[0-9]+\\.[0-9]+\\.[0-9]+$")) and
      (.endpoint_script_set_sha256 | test("^[a-f0-9]{64}$")) and
      ([.scripts[].name] | sort) == ["install-endpoint-windows.ps1", "install-noon-windows.ps1",
        "install-safe-chain.ps1", "uninstall-endpoint-windows.ps1", "uninstall-safe-chain.ps1"] and
      all(.scripts[]; (.sha256 | test("^[a-f0-9]{64}$")) and (.unsigned_sha256 | test("^[a-f0-9]{64}$")))
    ' "$tmp/manifest.json" >/dev/null || { echo 'Invalid signing manifest' >&2; exit 1; }

    endpoint_prefix=$(jq -r '"endpoint-protection/\(.endpoint_version)/\(.endpoint_script_set_sha256)"' "$tmp/manifest.json")
    while IFS=$'\t' read -r name key sha unsigned_sha; do
      prefix=$endpoint_prefix
      [[ "$name" != *-safe-chain.ps1 ]] || prefix="safe-chain/$version"
      if [[ "$key" != "$prefix/$name" && "$key" != "$prefix/signed/$sha/$name" ]]; then
        echo "Signing manifest has an unexpected S3 path: $name" >&2
        exit 1
      fi
      if [[ $(sha256sum "install-scripts/$name" | cut -d' ' -f1) != "$unsigned_sha" ]]; then
        echo "Signing manifest does not match the merged source or expected S3 path: $name" >&2
        exit 1
      fi
      curl -fsSL --connect-timeout 10 --max-time 30 --retry 3 --retry-all-errors -o "$tmp/$name" "$base/$key"
      if [[ $(sha256sum "$tmp/$name" | cut -d' ' -f1) != "$sha" ]]; then
        echo "Signed script checksum mismatch: $name" >&2
        exit 1
      fi
    done < <(jq -r '.scripts[] | [.name, .key, .sha256, .unsigned_sha256] | @tsv' "$tmp/manifest.json")
    mv "$tmp/"*.ps1 "$assets/"
    ;;
  *) echo "Unknown release operation: $mode" >&2; exit 1 ;;
esac
