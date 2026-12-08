!ifndef TYPORAS_CLASSES_ROOT
  !define TYPORAS_CLASSES_ROOT "Software\Classes"
!endif

!macro TyporaSRegisterShellNew
  ; An existing ShellNew provider already offers Markdown creation. Leave it intact.
  ClearErrors
  EnumRegValue $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" 0
  ${If} ${Errors}
    WriteRegStr HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "NullFile" ""
    WriteRegStr HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "TyporaSOwner" "$INSTDIR"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro TyporaSUnregisterShellNew
  ReadRegStr $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "TyporaSOwner"
  ${If} $R0 == "$INSTDIR"
    ReadRegStr $R0 HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "NullFile"
    ${If} $R0 == ""
      DeleteRegValue HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "NullFile"
    ${EndIf}
    DeleteRegValue HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew" "TyporaSOwner"
    DeleteRegKey /ifempty HKCU "${TYPORAS_CLASSES_ROOT}\.md\ShellNew"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
