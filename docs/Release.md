# Release Guide

## Steps

### 1. Create and push a version tag

```bash
git tag 1.0.0
git push origin 1.0.0
```

This triggers **Create Release**, which builds the binaries and saves the assets for the release.

### 2. Wait for artifacts to build

Monitor the [Actions tab](https://github.com/AikidoSec/safe-chain/actions) until the `Create Release` workflow completes.

### 3. Open and merge the version bump PR

Open the PR into `main` from the compare link in Slack. The `bump/safe-chain-<version>` branch pins the release version and binary checksums in `install-scripts/install-safe-chain.ps1`. Keep it to one commit with only those changes. If you amend it, retain the build trailers that identify the exact build to ship.

### 4. Wait for the signed draft

After the PR merges, `binary-signing-pipe` signs the five PowerShell scripts. **Download signed PowerShell release assets** checks for them starting ten minutes after the merge. A Windows job verifies that each script has a valid, timestamped Aikido signature and matches the merged source before the draft is assembled. To retry with the current workflow after signing finishes, run **Create Release** from `main` and enter the merged bump PR number.

### 5. Open and merge the README bump PR

After draft assembly, the workflow pushes `bump/readme-safe-chain-<version>` and posts its compare link in Slack. The branch updates the versioned README links and checksums using the draft's uploaded installers. Open and merge the PR before publishing the release so the npm package picks up the new README.

### 6. Publish the GitHub release

1. Go to the [Releases page](https://github.com/AikidoSec/safe-chain/releases)
2. Open the draft release created for your tag
3. Add release notes
4. Click **Publish release**

Publishing the release automatically triggers an npm publish. Pre-release versions (e.g. `1.0.0-beta`) are published to npm under a tag matching the pre-release identifier (e.g. `beta`). Stable versions are published to the `latest` tag.
