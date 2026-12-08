!include "${PROJECT_DIR}\shell-new.nsh"
!macro customInstall
  !insertmacro TyporaSRegisterShellNew
  WriteRegStr HKCU "Software\Classes\Applications\TyporaS.exe" "FriendlyAppName" "TyporaS"
  WriteRegStr HKCU "Software\Classes\Applications\TyporaS.exe\shell\open\command" "" '"$INSTDIR\TyporaS.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\TyporaS.exe\DefaultIcon" "" '"$INSTDIR\TyporaS.exe",0'
  WriteRegStr HKCU "Software\Classes\Applications\TyporaS.exe\SupportedTypes" ".md" ""
  WriteRegStr HKCU "Software\Classes\Applications\TyporaS.exe\SupportedTypes" ".markdown" ""
  WriteRegStr HKCU "Software\TyporaS\Capabilities" "ApplicationName" "TyporaS"
  WriteRegStr HKCU "Software\TyporaS\Capabilities" "ApplicationDescription" "TyporaS Markdown editor"
  WriteRegStr HKCU "Software\TyporaS\Capabilities\FileAssociations" ".md" "TyporaS.Markdown"
  WriteRegStr HKCU "Software\TyporaS\Capabilities\FileAssociations" ".markdown" "TyporaS.Markdown"
  WriteRegStr HKCU "Software\RegisteredApplications" "TyporaS" "Software\TyporaS\Capabilities"
!macroend
!macro customUnInstall
  !insertmacro TyporaSUnregisterShellNew
  ReadRegStr $R0 HKCU "Software\Classes\Applications\TyporaS.exe\shell\open\command" ""
  ${If} $R0 == '"$INSTDIR\TyporaS.exe" "%1"'
    DeleteRegKey HKCU "Software\Classes\Applications\TyporaS.exe"
    DeleteRegKey HKCU "Software\TyporaS\Capabilities"
    DeleteRegValue HKCU "Software\RegisteredApplications" "TyporaS"
  ${EndIf}
!macroend
