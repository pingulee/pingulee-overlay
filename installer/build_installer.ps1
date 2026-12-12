# PyInstaller 폴더 빌드(dist\pinglee) 다음에 실행: dist\pinglee-setup.exe 를 만든다.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Select-String -Path "$root\src\version.py" -Pattern "LOCAL_VERSION = '([0-9.]+)").Matches[0].Groups[1].Value
$candidates = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe")
$iscc = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw 'Inno Setup 6이 없습니다: winget install JRSoftware.InnoSetup' }
& $iscc /Q "/DAppVersion=$version" "$root\installer\pinglee.iss"
if ($LASTEXITCODE -ne 0) { throw "ISCC 실패 ($LASTEXITCODE)" }
Get-Item "$root\dist\pinglee-setup.exe"
