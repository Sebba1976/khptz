!define KH_STARTUP_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

!macro customInstall
  ; The installer is elevated; the app starts as the signed-in user, without UAC.
  SetRegView 64
  SetShellVarContext all
  ; Migration happens in the installing admin profile before other users log in.
  ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --machine-init' $R0
  ${If} $R0 != 0
    Abort "KH Studio could not migrate the shared machine settings. Existing settings were preserved."
  ${EndIf}
  ExecWait '"$SYSDIR\icacls.exe" "$APPDATA\KH Studio" /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)RX"' $R0
  ${If} $R0 != 0
    Abort "KH Studio could not secure the machine configuration folder."
  ${EndIf}
  ; Reset child ACLs, then apply inheritable permissions to the folder only.
  ; Applying /inheritance:r recursively would remove permissions from files.
  ExecWait '"$SYSDIR\icacls.exe" "$APPDATA\KH Studio\data" /reset /T /C' $R0
  ${If} $R0 != 0
    Abort "KH Studio could not prepare shared settings permissions."
  ${EndIf}
  ExecWait '"$SYSDIR\icacls.exe" "$APPDATA\KH Studio\data" /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)M"' $R0
  ${If} $R0 != 0
    Abort "KH Studio could not enable shared settings for standard users."
  ${EndIf}
  WriteRegStr HKLM "${KH_STARTUP_KEY}" "KH Studio" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --background'
  CreateShortCut "$DESKTOP\Close KH Studio and OBS.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--shutdown" "$INSTDIR\resources\app\icons\shutdown.ico" 0 SW_SHOWNORMAL "" "Close KH Studio and OBS cleanly before shutting down Windows"
!macroend

!macro customUnInstall
  SetRegView 64
  SetShellVarContext all
  Delete "$DESKTOP\Close KH Studio and OBS.lnk"
  ; Do not remove a startup registration that belongs to another installation.
  ReadRegStr $R0 HKLM "${KH_STARTUP_KEY}" "KH Studio"
  ${If} $R0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --background'
    DeleteRegValue HKLM "${KH_STARTUP_KEY}" "KH Studio"
  ${EndIf}
!macroend
