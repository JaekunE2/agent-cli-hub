Unicode true
RequestExecutionLevel user
Name "Agent CLI Hub"
OutFile "Agent-CLI-Hub-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Agent CLI Hub"
SetCompressor zlib
SetDatablockOptimize off
!include nsDialogs.nsh
!include LogicLib.nsh
!include Sections.nsh
!include FileFunc.nsh
!addplugindir /x86-unicode "."
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AgentCLIHub"
Icon "Hub.ico"
UninstallIcon "Hub.ico"
ManifestDPIAware true
AutoCloseWindow true
XPStyle on
BrandingText " "
Caption "Agent CLI Hub 설치"
UninstallCaption "Agent CLI Hub 제거"
VIProductVersion "${HUB_VERSION}.0"
VIAddVersionKey "ProductName" "Agent CLI Hub"
VIAddVersionKey "FileDescription" "Agent CLI Hub 설치 프로그램"
VIAddVersionKey "FileVersion" "${HUB_VERSION}"
VIAddVersionKey "ProductVersion" "${HUB_VERSION}"
VIAddVersionKey "LegalCopyright" "Agent CLI Hub"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\Korean.nlf"
Page custom Settings SettingsLeave
Page instfiles "" InstallProgress
Page custom Finished FinishLeave
UninstPage custom un.Confirm
UninstPage instfiles "" un.Progress
UninstPage custom un.Finished
!include update.nsh
!include pages.nsh
Var MigrationSource

Section "Agent CLI Hub (필수)" SEC_HUB
  SectionIn RO
  Call CheckDirectory
  StrCpy $MigrationSource ""
  ${If} ${Silent}
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/LOCALFROM=" $MigrationSource
    ${IfNot} ${Errors}
      ${If} $Updating == 1
      ${OrIf} $MigrationSource == ""
        SetErrorLevel 10
        Abort
      ${EndIf}
      IfFileExists "$MigrationSource\*.*" +3
      SetErrorLevel 10
      Abort
    ${Else}
      StrCpy $MigrationSource ""
      ClearErrors
    ${EndIf}
  ${EndIf}
  !include "install-files.nsh"
  SetOutPath "$INSTDIR\research-harness"
  SetOverwrite off
  File "payload\research-harness\config.json"
  SetOutPath "$INSTDIR\research-harness\template"
  File /r "payload\research-harness\template\*"
  SetOverwrite on
  SetOutPath "$INSTDIR"
  Delete "$INSTDIR\.hub-data-preserved"
  ClearErrors
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfErrors 0 +2
  Abort
  !include "retire-files.nsh"
  ${If} $MigrationSource != ""
    SetOutPath "$INSTDIR\hub"
    ClearErrors
    ExecWait '"$INSTDIR\agent-cli-hub.exe" --verify-package' $0
    ${If} ${Errors}
    ${OrIf} $0 != 0
      SetErrorLevel 11
      Abort
    ${EndIf}
    ExecWait '"$INSTDIR\runtime\hub-import.exe" --local "$MigrationSource\."' $0
    ${If} ${Errors}
    ${OrIf} $0 != 0
      SetErrorLevel 12
      Abort
    ${EndIf}
    SetOutPath "$INSTDIR"
  ${EndIf}
  IfSilent done
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "Agent CLI Hub"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${HUB_VERSION}"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\agent-cli-hub.exe"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  done:
SectionEnd
Section "시작 메뉴 바로가기" SEC_MENU
  IfSilent +2
  CreateShortcut "$SMPROGRAMS\Agent CLI Hub.lnk" "$INSTDIR\agent-cli-hub.exe" "" "$INSTDIR\agent-cli-hub.exe" 0
  IfSilent +2
  WriteRegDWORD HKCU "${REGKEY}" "SMPROGRAMS" 1
SectionEnd
Section /o "바탕 화면 바로가기" SEC_DESKTOP
  IfSilent +2
  CreateShortcut "$DESKTOP\Agent CLI Hub.lnk" "$INSTDIR\agent-cli-hub.exe" "" "$INSTDIR\agent-cli-hub.exe" 0
  IfSilent +2
  WriteRegDWORD HKCU "${REGKEY}" "DESKTOP" 1
SectionEnd

!include options.nsh

Function un.CheckFolder
  System::Call 'kernel32::GetFileAttributesW(w r0)i.r1'
  IntOp $1 $1 & 0x400
  IntCmp $1 0 +3
  StrCpy $1 0
  Return
  StrCpy $1 1
FunctionEnd

Section "Uninstall"
  IfFileExists "$INSTDIR\agent-cli-hub.exe" +2
  Abort
  IfSilent local
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  StrCmp $0 "" local
  StrCmp $0 "$INSTDIR" local
  MessageBox MB_OK|MB_ICONSTOP "등록된 설치 위치와 다릅니다. Windows 설치된 앱에서 제거하세요."
  Abort
  local:
  !insertmacro Available "agent-cli-hub.exe"
  !insertmacro Available "runtime\node.exe"
  !insertmacro Available "runtime\ai-usage.exe"
  !insertmacro Available "runtime\ptyhost.exe"
  !insertmacro Available "runtime\ccd.exe"
  !insertmacro Available "runtime\hub-import.exe"
  !insertmacro Available "runtime\hub-server.exe"
  !insertmacro Available "runtime\hub-native.node"
  !insertmacro Available "runtime\research-hook.exe"
  !insertmacro Available "runtime\verify-bib.exe"
  !insertmacro Available "runtime\paper-review.exe"
  SetOutPath "$TEMP"
  !include "uninstall-files.nsh"
  IfFileExists "$INSTDIR\agent-cli-hub.exe" 0 +3
  MessageBox MB_OK "Hub를 종료한 뒤 다시 시도하세요." /SD IDOK
  Abort
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  StrCmp $0 "$INSTDIR" 0 done
  ReadRegDWORD $1 HKCU "${REGKEY}" "SMPROGRAMS"
  StrCmp $1 1 0 +2
  Delete "$SMPROGRAMS\Agent CLI Hub.lnk"
  ReadRegDWORD $1 HKCU "${REGKEY}" "DESKTOP"
  StrCmp $1 1 0 +2
  Delete "$DESKTOP\Agent CLI Hub.lnk"
  DeleteRegKey HKCU "${REGKEY}"
  done:
  Delete "$INSTDIR\Uninstall.exe"
  FileOpen $0 "$INSTDIR\.hub-data-preserved" w
  FileClose $0
SectionEnd
