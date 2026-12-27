#Requires -Version 7.4
[CmdletBinding()]
param([Parameter(Mandatory)][string]$LanAddress)

$ErrorActionPreference = 'Stop'
$parsed = [Net.IPAddress]::Parse($LanAddress)
$parts = $parsed.GetAddressBytes()
if ($parts.Length -ne 4 -or !($parts[0] -eq 10 -or ($parts[0] -eq 192 -and $parts[1] -eq 168) -or
    ($parts[0] -eq 172 -and $parts[1] -ge 16 -and $parts[1] -le 31))) {
    throw 'Provide the private IPv4 address of the PC on your Wi-Fi.'
}

$directory = Join-Path $PSScriptRoot '.expo/workshop-local'
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$metadataPath = Join-Path $directory 'certificate.json'
if (Test-Path -LiteralPath $metadataPath) {
    $metadata = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
    if ($metadata.address -eq $LanAddress -and [DateTimeOffset]$metadata.expiresAt -gt [DateTimeOffset]::UtcNow.AddDays(1) -and
        (Test-Path -LiteralPath (Join-Path $directory 'workshop.pfx')) -and
        (Test-Path -LiteralPath (Join-Path $directory 'workshop-root.cer')) -and
        (Test-Path -LiteralPath (Join-Path $directory 'workshop-local.mobileconfig'))) {
        Get-Item -LiteralPath $directory
        return
    }
}

$rootKey = [Security.Cryptography.RSA]::Create(3072)
$serverKey = [Security.Cryptography.RSA]::Create(2048)
$root = $null
$signed = $null
$server = $null
try {
    $hash = [Security.Cryptography.HashAlgorithmName]::SHA256
    $padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
    $usage = [Security.Cryptography.X509Certificates.X509KeyUsageFlags]
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=Workshop Local Development', $rootKey, $hash, $padding)
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $true, 0, $true))
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new($usage::KeyCertSign, $true))
    $now = [DateTimeOffset]::UtcNow
    $expires = $now.AddDays(30)
    $root = $request.CreateSelfSigned($now.AddMinutes(-5), $now.AddDays(31))

    $leaf = [Security.Cryptography.X509Certificates.CertificateRequest]::new("CN=$LanAddress", $serverKey, $hash, $padding)
    $leaf.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false, $false, 0, $true))
    $leaf.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new(($usage::DigitalSignature -bor $usage::KeyEncipherment), $true))
    $purpose = [Security.Cryptography.OidCollection]::new()
    $null = $purpose.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1'))
    $leaf.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($purpose, $false))
    $names = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $names.AddIpAddress($parsed)
    $leaf.CertificateExtensions.Add($names.Build())
    $serial = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
    $serial[0] = ($serial[0] -band 127) -bor 1
    $signed = $leaf.Create($root, $now.AddMinutes(-5), $expires, $serial)
    $server = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::CopyWithPrivateKey($signed, $serverKey)

    $rootBytes = $root.Export([Security.Cryptography.X509Certificates.X509ContentType]::Cert)
    [IO.File]::WriteAllBytes((Join-Path $directory 'workshop-root.cer'), $rootBytes)
    [IO.File]::WriteAllBytes((Join-Path $directory 'workshop.pfx'), $server.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx, ''))
    $profileId = [guid]::NewGuid()
    $certificateId = [guid]::NewGuid()
    $certificate = [Convert]::ToBase64String($rootBytes)
    @"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadType</key><string>Configuration</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>site.zhimera.workshop.local</string>
<key>PayloadUUID</key><string>$profileId</string>
<key>PayloadDisplayName</key><string>Workshop Local Development</string>
<key>PayloadDescription</key><string>Certificate for the local Workshop server at $LanAddress. The server certificate expires after 30 days.</string>
<key>PayloadContent</key><array><dict>
<key>PayloadType</key><string>com.apple.security.root</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>site.zhimera.workshop.local.certificate</string>
<key>PayloadUUID</key><string>$certificateId</string>
<key>PayloadDisplayName</key><string>Workshop Local Development</string>
<key>PayloadCertificateFileName</key><string>workshop-root.cer</string>
<key>PayloadContent</key><data>$certificate</data>
</dict></array></dict></plist>
"@ | Set-Content -LiteralPath (Join-Path $directory 'workshop-local.mobileconfig') -Encoding utf8NoBOM
    @{address = $LanAddress; expiresAt = $expires.ToString('O')} | ConvertTo-Json | Set-Content -LiteralPath $metadataPath
} finally {
    if ($server) { $server.Dispose() }
    if ($signed) { $signed.Dispose() }
    if ($root) { $root.Dispose() }
    $serverKey.Dispose()
    $rootKey.Dispose()
}
Get-Item -LiteralPath $directory
