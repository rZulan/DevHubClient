#Requires -Version 7.4
[CmdletBinding()]
param([string]$LanAddress, [switch]$SkipWebBuild, [switch]$RebuildApi)

$ErrorActionPreference = 'Stop'
$client = Split-Path $PSScriptRoot -Parent
$workspace = Split-Path $client -Parent
$api = Join-Path $workspace 'api'
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
$vite = Join-Path $client 'node_modules/vite/bin/vite.js'
$desktopOrigin = 'http://localhost:5173'
$compiledOrigin = 'http://127.0.0.1:4173'

if (!$LanAddress) {
    $LanAddress = [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
        Where-Object { $_.OperationalStatus -eq 'Up' -and $_.GetIPProperties().GatewayAddresses.Address.IPAddressToString -match '^\d+\.' } |
        ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
        Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' -and $_.Address.IPAddressToString -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } |
        Select-Object -First 1 -ExpandProperty Address | Select-Object -ExpandProperty IPAddressToString
}
if (!$LanAddress) { throw 'Provide the private LAN address with -LanAddress.' }

$lanOrigin = "https://${LanAddress}:5443"
$certificates = & (Join-Path $PSScriptRoot 'New-LocalCertificate.ps1') -LanAddress $LanAddress
$logs = $certificates.FullName

function Test-Http([string]$Address) {
    try { (Invoke-WebRequest $Address -TimeoutSec 2 -ErrorAction Stop).StatusCode -eq 200 } catch { $false }
}

function Start-WorkshopProcess([string]$File, [string[]]$Arguments, [string]$Directory, [string]$Name) {
    Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $Directory -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logs "$Name.stdout.log") -RedirectStandardError (Join-Path $logs "$Name.stderr.log") | Out-Null
}

function Wait-WorkshopWeb([string]$Address, [string]$Name) {
    $deadline = [DateTime]::UtcNow.AddSeconds(45)
    do {
        if (Test-Http $Address) { return }
        Start-Sleep -Milliseconds 400
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "$Name did not start. Check the logs under $logs."
}

if (!(Test-Http "$desktopOrigin/workshop")) {
    Start-WorkshopProcess $node @('node_modules/vite/bin/vite.js', '--mode', 'development', '--host', 'localhost', '--strictPort') $client 'desktop'
    Wait-WorkshopWeb "$desktopOrigin/workshop" 'The PC web client'
}

function Test-PhoneOrigin {
    try {
        $response = Invoke-WebRequest 'https://localhost:7116/api/auth/desktop/exchange' -Method Options -Headers @{
            Origin = $lanOrigin
            'Access-Control-Request-Method' = 'POST'
        } -TimeoutSec 2 -SkipHttpErrorCheck
        @($response.Headers['Access-Control-Allow-Origin']) -contains $lanOrigin
    } catch { $false }
}

if ($RebuildApi -or !(Test-PhoneOrigin)) {
    $previousApiIds = @(Get-NetTCPConnection -State Listen -LocalPort 7116 -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)
    $sdk = Join-Path $workspace '.dotnet'
    if (Test-Path (Join-Path $sdk 'dotnet.exe')) { $env:Path = "$sdk;$env:Path" }
    $basePath = Join-Path $api 'src/DevHub.Api/appsettings.json'
    $developmentPath = Join-Path $api 'src/DevHub.Api/appsettings.Development.json'
    $baseOrigins = @( (Get-Content $basePath -Raw | ConvertFrom-Json).Frontend.AllowedOrigins ).Count
    $developmentOrigins = @( (Get-Content $developmentPath -Raw | ConvertFrom-Json).Frontend.AllowedOrigins ).Count
    $index = [Math]::Max($baseOrigins, $developmentOrigins)
    foreach ($variable in Get-ChildItem Env:) {
        if ($variable.Name -match '^Frontend__AllowedOrigins__(\d+)$') { $index = [Math]::Max($index, [int]$Matches[1] + 1) }
    }
    [Environment]::SetEnvironmentVariable("Frontend__AllowedOrigins__$index", $lanOrigin, 'Process')

    $windowsPowerShell = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
    $apiScript = Join-Path $api 'run-api.ps1'
    $arguments = @('-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $apiScript + '"'), '-Environment', 'Local')
    Start-WorkshopProcess $windowsPowerShell $arguments $api 'api'
    $deadline = [DateTime]::UtcNow.AddSeconds(75)
    do {
        $newApi = Get-NetTCPConnection -State Listen -LocalPort 7116 -ErrorAction SilentlyContinue |
            Where-Object { $_.OwningProcess -notin $previousApiIds } | Select-Object -First 1
        if ($newApi -and (Test-PhoneOrigin)) { break }
        if ([DateTime]::UtcNow -ge $deadline) { throw "The API did not accept $lanOrigin. Check the API logs under $logs." }
        Start-Sleep -Milliseconds 500
    } while ($true)
}

if (!$SkipWebBuild) {
    $watchArguments = @(('"' + $vite + '"'), 'build', '--watch', '--emptyOutDir=false')
    $watchCommand = $watchArguments -join ' '
    $watcher = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($watchCommand, [StringComparison]::OrdinalIgnoreCase) } |
        Select-Object -First 1
    if (!$watcher) {
        Push-Location $client
        try {
            & npm.cmd run build
            if ($LASTEXITCODE -ne 0) { throw 'The Workshop client build failed.' }
        } finally { Pop-Location }

        Start-WorkshopProcess $node $watchArguments $client 'web-watch'
    }
}
if (!(Test-Path (Join-Path $client 'dist/index.html'))) { throw 'Build the Workshop web client before using -SkipWebBuild.' }
if (!(Test-Http "$compiledOrigin/workshop")) {
    Start-WorkshopProcess $node @('node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort') $client 'compiled'
    Wait-WorkshopWeb "$compiledOrigin/workshop" 'The compiled Workshop client'
}

$profile = "http://${LanAddress}:5480/workshop-local.mobileconfig"
if (!(Test-Http $profile)) {
    Start-WorkshopProcess $node @('local-workshop.mjs', $LanAddress, '.expo/workshop-local') $PSScriptRoot 'relay'
    Wait-WorkshopWeb $profile 'Workshop over Wi-Fi'
}

Write-Host "Workshop on Wi-Fi: $lanOrigin"
Write-Host "iPhone certificate: $profile"
Write-Host 'Approve your phone on this PC at http://127.0.0.1:5481/'
