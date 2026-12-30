Var Folder
Var MenuLink
Var DesktopLink

Function Browse
  Pop $0
  ${NSD_GetText} $Folder $0
  nsDialogs::SelectFolderDialog "Agent CLI Hub 설치 위치 선택" $0
  Pop $0
  ${If} $0 != error
    ${NSD_SetText} $Folder $0
  ${EndIf}
FunctionEnd

Function Settings
  ${If} $Updating == 1
    ${If} $Previous == "${HUB_VERSION}"
      !insertmacro Screen "Hub 업데이트" "현재 버전 ${HUB_VERSION}에서 변경 사항을 확인하고 복구합니다." "업데이트"
    ${Else}
      !insertmacro Screen "Hub 업데이트" "설치된 버전  $Previous    →    새 버전  ${HUB_VERSION}" "업데이트"
    ${EndIf}
    !insertmacro Label 94 27 15 1 "기존 설치 위치"
    ${NSD_CreateText} 0 0 100% 20u "$INSTDIR"
    Pop $Folder
    SendMessage $Folder ${EM_SETREADONLY} 1 0
    HubUI::Control /NOUNLOAD $Folder 0 126 420 34 14 4
    !insertmacro Label 174 56 14 2 "변경되거나 누락된 프로그램 파일만 적용합니다.$\r$\n프로젝트, 설정과 바로가기는 유지됩니다."
    ${NSD_CreateButton} 0 0 100% 20u "Hub 제거(&U)"
    Pop $0
    HubUI::Control /NOUNLOAD $0 0 256 120 36 15 3
    ${NSD_OnClick} $0 RemoveHub
    nsDialogs::Show
    Return
  ${EndIf}
  !insertmacro Screen "설치 설정" "현재 Windows 사용자 계정에 Agent CLI Hub를 설치합니다." "설치하기"
  !insertmacro Label 94 27 15 1 "설치 위치(&L)"
  ${NSD_CreateDirRequest} 0 0 100% 20u "$INSTDIR"
  Pop $Folder
  HubUI::Control /NOUNLOAD $Folder 0 126 330 34 14 4
  ${NSD_CreateButton} 0 0 100% 20u "변경(&B)"
  Pop $0
  HubUI::Control /NOUNLOAD $0 340 126 80 34 14 3
  ${NSD_OnClick} $0 Browse
  SectionGetSize ${SEC_HUB} $1
  IntOp $1 $1 + 1023
  IntOp $1 $1 / 1024
  !insertmacro Label 169 25 13 2 "필요한 디스크 공간  $1 MB"
  !insertmacro Label 217 28 15 1 "바로가기"
  ${NSD_CreateCheckbox} 0 0 100% 20u "시작 메뉴에 추가(&M)"
  Pop $MenuLink
  HubUI::Control /NOUNLOAD $MenuLink 0 248 420 33 15 0
  ${NSD_Check} $MenuLink
  ${NSD_CreateCheckbox} 0 0 100% 20u "바탕 화면에 추가(&D)"
  Pop $DesktopLink
  HubUI::Control /NOUNLOAD $DesktopLink 0 284 420 33 15 0
  nsDialogs::Show
FunctionEnd

Function SettingsLeave
  ${If} $Updating == 1
    Call CheckDirectory
    SectionSetFlags ${SEC_MENU} 0
    SectionSetFlags ${SEC_DESKTOP} 0
    Return
  ${EndIf}
  ${NSD_GetText} $Folder $INSTDIR
  Call CheckDirectory
  ${NSD_GetState} $MenuLink $0
  SectionSetFlags ${SEC_MENU} $0
  ${NSD_GetState} $DesktopLink $0
  SectionSetFlags ${SEC_DESKTOP} $0
FunctionEnd

Function CheckDirectory
  StrCpy $3 $INSTDIR
  IfFileExists "$INSTDIR\agent-cli-hub.exe" 0 +2
  StrCpy $Updating 1
  !insertmacro Available "agent-cli-hub.exe"
  !insertmacro Available "runtime\node.exe"
  !insertmacro Available "runtime\ai-usage.exe"
  !insertmacro Available "runtime\ptyhost.exe"
  !insertmacro Available "runtime\hub-import.exe"
  !insertmacro Available "runtime\hub-server.exe"
  !insertmacro Available "runtime\hub-native.node"
  !insertmacro Available "runtime\research-hook.exe"
  !insertmacro Available "runtime\verify-bib.exe"
  !insertmacro Available "runtime\paper-review.exe"
  System::Call 'shlwapi::PathIsRelativeW(w r3)i.r0'
  StrCmp $0 0 0 invalid
  System::Call 'shlwapi::PathIsRootW(w r3)i.r0'
  StrCmp $0 0 0 invalid
  ${GetRoot} "$INSTDIR" $2
  StrCmp $2 "" invalid
  StrCpy $2 "$2\"
  System::Call 'kernel32::GetDiskFreeSpaceExW(w r2,*l .r1,p 0,p 0)i.r0'
  ${If} $0 != 0
    SectionGetSize ${SEC_HUB} $2
    System::Int64Op $1 / 1024
    Pop $1
    System::Int64Op $1 < $2
    Pop $1
    ${If} $1 == 1
      MessageBox MB_OK|MB_ICONEXCLAMATION "디스크 공간이 부족합니다. 다른 저장 위치를 선택하세요." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
  IfFileExists "$INSTDIR" 0 ready
  IfFileExists "$INSTDIR\*.*" 0 invalid
  IfFileExists "$INSTDIR\agent-cli-hub.exe" ready
  IfFileExists "$INSTDIR\.hub-data-preserved" ready
  FindFirst $0 $1 "$INSTDIR\*"
  check:
    StrCmp $1 "" empty
    StrCmp $1 "." next
    StrCmp $1 ".." next
    FindClose $0
  invalid:
    MessageBox MB_OK|MB_ICONEXCLAMATION "새 폴더 또는 기존 Hub 설치 폴더를 선택하세요." /SD IDOK
    Abort
  next:
    FindNext $0 $1
    Goto check
  empty:
    FindClose $0
  ready:
FunctionEnd
