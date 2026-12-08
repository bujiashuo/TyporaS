param([string]$MakeNsis = 'C:\Users\25479\AppData\Local\electron-builder\Cache\nsis\nsis-3.0.4.1\makensis.exe')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$testRoot = Join-Path $projectRoot ('test-results\shellnew-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
$registryRoot = 'Software\TyporaS\ShellNewTest-' + [guid]::NewGuid().ToString('N')
$testExe = Join-Path $testRoot 'shellnew-test.exe'
$includePath = Join-Path $projectRoot 'shell-new.nsh'
$source = @'
Unicode true
Name "TyporaS ShellNew isolated test"
OutFile "__EXE__"
RequestExecutionLevel user
SilentInstall silent
!include "LogicLib.nsh"
!define TYPORAS_CLASSES_ROOT "__REG__"
!include "__INCLUDE__"
Section
  StrCpy $INSTDIR "isolated-test-install"
  !insertmacro TyporaSRegisterShellNew
  ClearErrors
  ReadRegStr $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "NullFile"
  IfErrors failed
  ReadRegStr $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "TyporaSOwner"
  StrCmp $R0 "$INSTDIR" 0 failed
  !insertmacro TyporaSUnregisterShellNew
  ClearErrors
  ReadRegStr $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "NullFile"
  IfErrors +2
  Goto failed
  WriteRegStr HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "FileName" "foreign-template.md"
  !insertmacro TyporaSRegisterShellNew
  !insertmacro TyporaSUnregisterShellNew
  ReadRegStr $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "FileName"
  StrCmp $R0 "foreign-template.md" 0 failed
  DeleteRegKey HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew"
  WriteRegStr HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "NullFile" ""
  !insertmacro TyporaSRegisterShellNew
  !insertmacro TyporaSUnregisterShellNew
  ClearErrors
  ReadRegStr $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "NullFile"
  IfErrors failed
  DeleteRegKey HKCU "${TYPORAS_CLASSES_ROOT}"
  SetErrorLevel 0
  Goto finished
failed:
  DeleteRegKey HKCU "${TYPORAS_CLASSES_ROOT}"
  SetErrorLevel 1
finished:
SectionEnd
'@
$source = $source.Replace('__EXE__',$testExe).Replace('__REG__',$registryRoot).Replace('__INCLUDE__',$includePath)
$nsi = Join-Path $testRoot 'shellnew-test.nsi'
Set-Content -LiteralPath $nsi -Value $source -Encoding utf8BOM
& $MakeNsis /V2 $nsi
if ($LASTEXITCODE -ne 0) { throw 'NSIS test compilation failed' }
$process = Start-Process -FilePath $testExe -PassThru -Wait -WindowStyle Hidden
if ($process.ExitCode -ne 0) { throw 'ShellNew registry assertions failed' }
Write-Output 'PASS: ShellNew registration, owned uninstall cleanup, pre-existing FileName and NullFile providers preserved (isolated HKCU test key)'

