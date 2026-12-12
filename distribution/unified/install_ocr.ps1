#requires -version 5.1
$ErrorActionPreference='Stop'
$principal=New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if(-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
 Start-Process -FilePath "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -Verb RunAs -ArgumentList @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',('"'+$PSCommandPath+'"')) -Wait
 exit
}
try {
 foreach($language in @('ko-KR','zh-CN','zh-TW')){
  Write-Host "Checking OCR: $language"
  $capability=Get-WindowsCapability -Online -Name "Language.OCR~~~$language~*" | Select-Object -First 1
  if(-not $capability){throw "OCR capability unavailable: $language"}
  if($capability.State -ne 'Installed'){
   $result=Add-WindowsCapability -Online -Name $capability.Name
   $final=Get-WindowsCapability -Online -Name $capability.Name
   if($final.State -ne 'Installed'){throw "OCR installation not confirmed: $language"}
   if($result.RestartNeeded){Write-Host 'Windows restart required.'}
  }
 }
 Write-Host 'Korean, Simplified Chinese and Traditional Chinese OCR ready. Restart pingulee.' -ForegroundColor Green
}catch{
 Write-Host $_.Exception.Message -ForegroundColor Red
 $_.Exception.Message | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'ocr-install-error.txt') -Encoding UTF8
}finally{Read-Host 'Press Enter to close'}
