Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user
AllowSkipFiles off
ShowInstDetails nevershow
ShowUninstDetails nevershow

!include MUI2.nsh
!include FileFunc.nsh
!include LogicLib.nsh
!include nsDialogs.nsh
!include WinVer.nsh
!include WordFunc.nsh
!include x64.nsh
!include "${FILES}"

!define EXE "${NAME}.exe"
!define UNINSTALLER "Uninstall ${NAME}.exe"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"
!define CLASSES "Software\Classes"
!define BOOK_CLASS "${APP_ID}.book"
!define START_MENU "$SMPROGRAMS\${NAME}.lnk"
!define DESKTOP "$DESKTOP\${NAME}.lnk"
!define EXIT_REFUSED 2
!define EXIT_OPEN 3
!define EXIT_FAILED 4

Name "${NAME}"
OutFile "${OUT}"
BrandingText "${NAME} ${VERSION}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
InstallDirRegKey HKCU "${UNINSTALL_KEY}" InstallLocation

VIProductVersion "${VERSION}.0"
VIFileVersion "${VERSION}.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey FileDescription "${NAME} Setup"
VIAddVersionKey CompanyName "${PUBLISHER}"
VIAddVersionKey LegalCopyright "${PUBLISHER}"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Open the app"
!define MUI_FINISHPAGE_SHOWREADME ""
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Add a desktop shortcut"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION AddDesktopShortcut

!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ShowDesktopChoice
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE RemoveDesktopShortcut
!insertmacro MUI_PAGE_FINISH
UninstPage custom un.AskAboutData un.ReadAnswer
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English

Var OldFolder
Var OldVersion
Var Upgrading
Var RemoveData
Var RemoveChoice

!macro STOP_IF_OPEN FOLDER
  ${DoWhile} ${FileExists} "${FOLDER}\${EXE}"
    ClearErrors
    FileOpen $0 "${FOLDER}\${EXE}" a
    ${IfNot} ${Errors}
      FileClose $0
      ${Break}
    ${EndIf}
    ${If} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${NAME} is open. Close it, then choose Retry." /SD IDCANCEL IDCANCEL`
      SetErrorLevel ${EXIT_OPEN}
      Quit
    ${EndIf}
  ${Loop}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "${NAME} needs 64-bit Windows 10 or 11." /SD IDOK
    SetErrorLevel ${EXIT_REFUSED}
    Quit
  ${EndIf}
  ReadRegStr $OldFolder HKCU "${UNINSTALL_KEY}" InstallLocation
  ReadRegStr $OldVersion HKCU "${UNINSTALL_KEY}" DisplayVersion
  ${If} $OldFolder != ""
  ${AndIf} ${FileExists} "$OldFolder\${EXE}"
    StrCpy $Upgrading 1
    ${VersionCompare} $OldVersion ${VERSION} $0
    ${If} $0 == 1
      MessageBox MB_OK|MB_ICONINFORMATION "${NAME} $OldVersion is already installed, and this setup file is for the older version ${VERSION}. Nothing was changed." /SD IDOK
      SetErrorLevel ${EXIT_REFUSED}
      Quit
    ${EndIf}
  ${EndIf}
FunctionEnd

Function AddDesktopShortcut
  CreateShortcut "${DESKTOP}" "$INSTDIR\${EXE}"
FunctionEnd

Function ShowDesktopChoice
  ${IfNot} ${FileExists} "${DESKTOP}"
    ${NSD_Uncheck} $mui.FinishPage.ShowReadme
  ${EndIf}
FunctionEnd

Function RemoveDesktopShortcut
  Delete "${DESKTOP}"
FunctionEnd

Section
  !insertmacro STOP_IF_OPEN "$INSTDIR"
  ClearErrors
  CreateDirectory "$INSTDIR"
  FileOpen $0 "$INSTDIR\${UNINSTALLER}.new" w
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONSTOP "This folder can’t be written to: $INSTDIR. Run setup again and choose another one." /SD IDOK
    SetErrorLevel ${EXIT_FAILED}
    Quit
  ${EndIf}
  FileClose $0
  Delete "$INSTDIR\${UNINSTALLER}.new"

  ${If} $Upgrading == 1
    !insertmacro STOP_IF_OPEN "$OldFolder"
    ${If} ${FileExists} "$OldFolder\${UNINSTALLER}"
      ExecWait '"$OldFolder\${UNINSTALLER}" /S /UPGRADE _?=$OldFolder' $0
      ${If} $0 != 0
        MessageBox MB_OK|MB_ICONSTOP "The version already installed couldn’t be replaced. Restart Windows, then run setup again." /SD IDOK
        SetErrorLevel ${EXIT_FAILED}
        Quit
      ${EndIf}
      Delete "$OldFolder\${UNINSTALLER}"
      RMDir "$OldFolder"
    ${EndIf}
  ${EndIf}

  !insertmacro INSTALL_FILES
  WriteUninstaller "$INSTDIR\${UNINSTALLER}"

  CreateShortcut "${START_MENU}" "$INSTDIR\${EXE}"
  ${If} $Upgrading != 1
  ${OrIf} ${FileExists} "${DESKTOP}"
    Call AddDesktopShortcut
  ${EndIf}

  WriteRegStr HKCU "${CLASSES}\${EXTENSION}" "" "${BOOK_CLASS}"
  WriteRegStr HKCU "${CLASSES}\${BOOK_CLASS}" "" "${NAME} book"
  WriteRegStr HKCU "${CLASSES}\${BOOK_CLASS}\DefaultIcon" "" "$INSTDIR\resources\book.ico"
  WriteRegStr HKCU "${CLASSES}\${BOOK_CLASS}\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  ${RefreshShellIcons}

  WriteRegStr HKCU "${UNINSTALL_KEY}" DisplayName "${NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" DisplayIcon "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" Publisher "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" InstallLocation "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" UninstallString '"$INSTDIR\${UNINSTALLER}"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" QuietUninstallString '"$INSTDIR\${UNINSTALLER}" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" EstimatedSize ${KILOBYTES}
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" NoModify 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" NoRepair 1
SectionEnd

Function un.onInit
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/UPGRADE" $1
  ${IfNot} ${Errors}
    StrCpy $Upgrading 1
  ${EndIf}
  ClearErrors
  ${GetOptions} $0 "/REMOVEDATA" $1
  ${IfNot} ${Errors}
    StrCpy $RemoveData 1
  ${EndIf}
FunctionEnd

Function un.AskAboutData
  !insertmacro MUI_HEADER_TEXT "Uninstall ${NAME}" "Your books are never deleted."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 24u "What should happen to your settings and backups?"
  Pop $0
  ${NSD_CreateRadioButton} 0 28u 100% 14u "Keep my settings and backups"
  Pop $0
  ${NSD_CreateRadioButton} 0 46u 100% 14u "Remove my settings and backups"
  Pop $RemoveChoice
  ${If} $RemoveData == 1
    ${NSD_Check} $RemoveChoice
  ${Else}
    ${NSD_Check} $0
  ${EndIf}
  GetDlgItem $0 $HWNDPARENT 1
  ${NSD_SetText} $0 "Uninstall"
  nsDialogs::Show
FunctionEnd

Function un.ReadAnswer
  ${NSD_GetState} $RemoveChoice $RemoveData
FunctionEnd

Function un.RemoveAllButBooks
  Push $R1
  Push $R2
  FindFirst $R1 $R2 "$R0\*.*"
  ${DoWhile} $R2 != ""
    ${If} $R2 != "."
    ${AndIf} $R2 != ".."
      System::Call 'kernel32::GetFileAttributesW(w "$R0\$R2")i.r0'
      IntOp $1 $0 & 0x410
      ${If} $1 = 0x10
        Push $R0
        StrCpy $R0 "$R0\$R2"
        Call un.RemoveAllButBooks
        Pop $R0
      ${ElseIf} $1 = 0x410
        RMDir "$R0\$R2"
      ${Else}
        ${GetFileExt} $R2 $1
        ${If} ".$1" != "${EXTENSION}"
          Delete "$R0\$R2"
        ${EndIf}
      ${EndIf}
    ${EndIf}
    FindNext $R1 $R2
  ${Loop}
  FindClose $R1
  RMDir "$R0"
  Pop $R2
  Pop $R1
FunctionEnd

Section Uninstall
  !insertmacro STOP_IF_OPEN "$INSTDIR"
  !insertmacro REMOVE_FILES
  ${If} $Upgrading != 1
    Delete "$INSTDIR\${UNINSTALLER}"
    RMDir "$INSTDIR"
    Delete "${START_MENU}"
    Delete "${DESKTOP}"
    ReadRegStr $0 HKCU "${CLASSES}\${EXTENSION}" ""
    ${If} $0 == "${BOOK_CLASS}"
      DeleteRegKey HKCU "${CLASSES}\${EXTENSION}"
    ${EndIf}
    DeleteRegKey HKCU "${CLASSES}\${BOOK_CLASS}"
    DeleteRegKey HKCU "${UNINSTALL_KEY}"
    ${RefreshShellIcons}
    ${If} $RemoveData == 1
      StrCpy $R0 "$APPDATA\${NAME}"
      Call un.RemoveAllButBooks
    ${EndIf}
  ${EndIf}
SectionEnd
