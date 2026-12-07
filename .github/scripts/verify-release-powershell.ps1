param(
    [Parameter(Mandatory)]
    [string]$SignedDirectory
)

$ErrorActionPreference = 'Stop'
# Update this fingerprint alongside the production code-signing certificate.
$expectedCertificate = 'CF4387C2D153A7D85D4D3708D2B1FF6A59437385845C129E99051DBB036AA43D'
$names = @(
    'install-endpoint-windows.ps1'
    'install-noon-windows.ps1'
    'install-safe-chain.ps1'
    'uninstall-endpoint-windows.ps1'
    'uninstall-safe-chain.ps1'
)
$signatureBlock = '\r?\n# SIG # Begin signature block\r?\n(?:# [A-Za-z0-9+/=]+\r?\n)+# SIG # End signature block(?:\r?\n)?\z'
$utf8 = [System.Text.UTF8Encoding]::new($false, $true)

foreach ($name in $names) {
    $path = Join-Path $SignedDirectory $name
    $signature = Get-AuthenticodeSignature -LiteralPath $path
    if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate -or
        $signature.SignerCertificate.GetCertHashString([System.Security.Cryptography.HashAlgorithmName]::SHA256) -ne $expectedCertificate) {
        throw "${name}: expected a valid, timestamped signature from the Aikido release certificate (status: $($signature.Status))."
    }

    $signed = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $path).Path, $utf8)
    $sourcePath = Join-Path 'install-scripts' $name
    $source = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $sourcePath).Path, $utf8)
    $block = [regex]::Match($signed, $signatureBlock)
    if (!$block.Success -or $signed.Substring(0, $block.Index).Replace("`r`n", "`n") -cne $source.Replace("`r`n", "`n")) {
        throw "${name}: the signed script body differs from the merged source."
    }
    Write-Host "${name}: valid timestamped Aikido signature and matching source."
}
