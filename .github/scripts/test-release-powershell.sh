#!/usr/bin/env bash
set -euo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
script="$repo/.github/scripts/release-powershell.sh"
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
cd "$work"
mkdir -p assets install-scripts s3/safe-chain/1.2.4
cp "$repo/install-scripts/"*.ps1 install-scripts/
installer=install-scripts/install-safe-chain.ps1
git init -q
git config user.name 'Release test'
git config user.email 'release-test@example.invalid'
git config commit.gpgsign false

for platform in macos-{x64,arm64} linux-{x64,arm64} linuxstatic-{x64,arm64} win-{x64,arm64}.exe; do
  echo "$platform" > "assets/safe-chain-$platform"
done
bash "$script" pin 1.2.3 assets
git add "$installer"
git commit -qm 'Previous release installer'
bash "$script" pin 1.2.4 assets
git add "$installer"
git commit -qm 'Pin the release installer'
bash "$script" verify-bump 1.2.4 assets
cp assets/safe-chain-win-arm64.exe original
echo 'wrong build' > assets/safe-chain-win-arm64.exe
if bash "$script" verify-bump 1.2.4 assets; then exit 1; fi
mv original assets/safe-chain-win-arm64.exe

echo '# Unrelated installer edit' >> "$installer"
git add "$installer"
git commit -q --amend --no-edit
if bash "$script" verify-bump 1.2.4 assets; then exit 1; fi
git show "HEAD^1:$installer" > "$installer"
bash "$script" pin 1.2.4 assets

export GITHUB_REPOSITORY=AikidoSec/safe-chain PR_NUMBER=42
export MERGE_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
set_hash=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
for source in install-scripts/*.ps1; do
  name=${source##*/}
  prefix="endpoint-protection/v1.10.45/$set_hash"
  [[ "$name" != *-safe-chain.ps1 ]] || prefix=safe-chain/1.2.4
  mkdir -p "s3/$prefix"
  cat "$source" > "s3/$prefix/$name"
  echo '# Test signature fixture' >> "s3/$prefix/$name"
  jq -n --arg name "$name" --arg key "$prefix/$name" \
    --arg unsigned "$(sha256sum "$source" | cut -d' ' -f1)" \
    --arg signed "$(sha256sum "s3/$prefix/$name" | cut -d' ' -f1)" \
    '{name: $name, key: $key, unsigned_sha256: $unsigned, sha256: $signed}'
done | jq -s --arg set_hash "$set_hash" '{repo: env.GITHUB_REPOSITORY, tag: "1.2.4",
  merge_sha: env.MERGE_SHA, pull_request: (env.PR_NUMBER | tonumber), endpoint_version: "v1.10.45",
  endpoint_script_set_sha256: $set_hash, scripts: .}' > s3/safe-chain/1.2.4/manifest.json

curl() {
  local url=${*: -1} output=''
  while (( $# )); do
    if [[ "$1" == -o ]]; then output=$2; break; fi
    shift
  done
  [[ "$url" == https://static-signed-binaries.aikido.dev/* && -n "$output" ]]
  cp "s3/${url#https://static-signed-binaries.aikido.dev/}" "$output"
}
export -f curl

if PR_NUMBER=43 bash "$script" download 1.2.4 assets; then exit 1; fi
file=s3/safe-chain/1.2.4/uninstall-safe-chain.ps1
cp "$file" original
echo 'wrong script' > "$file"
if bash "$script" download 1.2.4 assets; then exit 1; fi
[[ -z $(find assets -name '*.ps1' -print) ]]
mv original "$file"

bash "$script" download 1.2.4 assets
manifest=s3/safe-chain/1.2.4/manifest.json
while IFS=$'\t' read -r key sha name; do
  signed_key="${key%/*}/signed/$sha/$name"
  mkdir -p "s3/${signed_key%/*}"
  mv "s3/$key" "s3/$signed_key"
done < <(jq -r '.scripts[] | [.key, .sha256, .name] | @tsv' "$manifest")
jq '.scripts |= map(.key |= sub("/[^/]+$"; "") as $script |
  $script | .key += "/signed/\(.sha256)/\(.name)")' "$manifest" > updated-manifest.json
mv updated-manifest.json "$manifest"
cp "$manifest" original-manifest.json
jq '.scripts[0].key |= sub("/signed/[^/]+/"; "/signed/invalid/")' original-manifest.json > "$manifest"
if bash "$script" download 1.2.4 assets; then exit 1; fi
mv original-manifest.json "$manifest"
bash "$script" download 1.2.4 assets
for source in install-scripts/*.ps1; do
  name=${source##*/}
  key=$(jq -r --arg name "$name" '.scripts[] | select(.name == $name) | .key' s3/safe-chain/1.2.4/manifest.json)
  cmp "s3/$key" "assets/$name"
done
echo 'Safe Chain PowerShell release checks passed'
