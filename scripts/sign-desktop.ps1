param([string]$File, [switch]$Preflight)
$ErrorActionPreference = 'Stop'
$id = $env:HUB_SIGN_CERT
if (!$id) {
    if ($env:HUB_REQUIRE_SIGNING -eq '1') { throw 'HUB_SIGN_CERT is required.' }
    if ($Preflight) { return }
    Write-Warning 'Unsigned test build'
    return
}
if ($id -notmatch '^[A-Fa-f0-9]{40}$') { throw 'Invalid certificate identifier' }
if ($env:HUB_REQUIRE_SIGNING -eq '1' -and !$env:HUB_TIMESTAMP_URL) {
    throw 'HUB_TIMESTAMP_URL is required for distribution.'
}
$cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Where-Object Thumbprint -eq $id
if (!$cert.HasPrivateKey -or !$cert.Verify() -or $cert.Subject -eq $cert.Issuer) {
    throw 'A trusted publisher certificate with a private key is required.'
}
if ($Preflight) { return }
if (!$File) { throw 'Missing file to sign' }
$options = @{ LiteralPath=$File; Certificate=$cert; HashAlgorithm='SHA256' }
if ($env:HUB_TIMESTAMP_URL) { $options.TimestampServer = $env:HUB_TIMESTAMP_URL }
$signature = Set-AuthenticodeSignature @options
$check = Get-AuthenticodeSignature -LiteralPath $File
if ($signature.Status -ne 'Valid' -or $check.Status -ne 'Valid' -or $check.SignerCertificate.Thumbprint -ne $id) {
    throw 'Publisher signature verification failed.'
}
if ($env:HUB_TIMESTAMP_URL -and !$check.TimeStamperCertificate) { throw 'Missing timestamp' }
