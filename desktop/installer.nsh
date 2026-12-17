!define KH_STARTUP_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

!macro customInstall
  ; The installer is elevated; the app starts as the signed-in user, without UAC.
  SetRegView 64
  WriteRegStr HKLM "${KH_STARTUP_KEY}" "KH Studio" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --background'
!macroend

!macro customUnInstall
  SetRegView 64
  ; Do not remove a startup registration that belongs to another installation.
  ReadRegStr $R0 HKLM "${KH_STARTUP_KEY}" "KH Studio"
  ${If} $R0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --background'
    DeleteRegValue HKLM "${KH_STARTUP_KEY}" "KH Studio"
  ${EndIf}
!macroend
