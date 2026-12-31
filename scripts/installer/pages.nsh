Var Page
Var RunHub
Var SideHub

!macro Frame PREFIX
Function ${PREFIX}.onGUIInit
  HubUI::Frame /NOUNLOAD "v${HUB_VERSION}"
FunctionEnd
Function ${PREFIX}.onGUIEnd
  HubUI::Release /NOUNLOAD
FunctionEnd
!macroend
!insertmacro Frame ""
!insertmacro Frame "un"

!macro Label Y HEIGHT SIZE KIND TEXT
  ${NSD_CreateLabel} 0 0 100% 10u "${TEXT}"
  Pop $0
  HubUI::Control /NOUNLOAD $0 0 ${Y} 420 ${HEIGHT} ${SIZE} ${KIND}
!macroend

!macro Screen TITLE DESC ACTION
  nsDialogs::Create 1018
  Pop $Page
  ${If} $Page == error
    MessageBox MB_OK|MB_ICONSTOP "설치 화면을 열지 못했습니다."
    Quit
  ${EndIf}
  HubUI::Page /NOUNLOAD $Page "${ACTION}"
  !insertmacro Label 0 49 28 1 "${TITLE}"
  !insertmacro Label 54 50 15 2 "${DESC}"
!macroend

Function InstallProgress
  ${If} $Updating == 1
    HubUI::Progress /NOUNLOAD "Hub 업데이트 중"
  ${Else}
    HubUI::Progress /NOUNLOAD "Hub 설치 중"
  ${EndIf}
FunctionEnd

Function .onInstFailed
  HubUI::ProgressFailed /NOUNLOAD "설치 또는 업데이트 실패 · 세부 정보를 확인하세요."
FunctionEnd

Function un.onUninstFailed
  HubUI::ProgressFailed /NOUNLOAD "제거 실패 · 세부 정보를 확인하세요."
FunctionEnd

Function Finished
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
  ${If} $Updating == 1
    !insertmacro Screen "업데이트 완료" "Agent CLI Hub ${HUB_VERSION} 적용을 마쳤습니다." "완료"
  ${Else}
    !insertmacro Screen "설치 완료" "Agent CLI Hub를 사용할 준비가 됐습니다." "완료"
  ${EndIf}
  !insertmacro Label 118 27 15 1 "설치 위치"
  ${NSD_CreateText} 0 0 100% 20u "$INSTDIR"
  Pop $0
  SendMessage $0 ${EM_SETREADONLY} 1 0
  HubUI::Control /NOUNLOAD $0 0 153 420 34 14 4
  ${NSD_CreateCheckbox} 0 0 100% 20u "Agent CLI Hub 실행(&R)"
  Pop $RunHub
  HubUI::Control /NOUNLOAD $RunHub 0 200 420 32 15 0
  ${NSD_Check} $RunHub
  ${If} $Updating != 1
    ${NSD_CreateCheckbox} 0 0 100% 20u "기존 Hub를 유지하고 병행 실행 (17777)(&S)"
    Pop $SideHub
    HubUI::Control /NOUNLOAD $SideHub 0 238 420 32 15 0
    !insertmacro Label 278 44 14 2 "첫 실행에서 데이터 이전을 선택할 수 있습니다."
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function FinishLeave
  ${NSD_GetState} $RunHub $0
  ${If} $0 == ${BST_CHECKED}
    ${If} $Updating == 1
      Exec '"$INSTDIR\agent-cli-hub.exe"'
    ${Else}
      ${NSD_GetState} $SideHub $1
      ${If} $1 == ${BST_CHECKED}
        Exec '"$INSTDIR\agent-cli-hub.exe" --setup --side'
      ${Else}
        Exec '"$INSTDIR\agent-cli-hub.exe" --setup'
      ${EndIf}
    ${EndIf}
  ${EndIf}
FunctionEnd

Function un.Confirm
  !insertmacro Screen "Hub 제거" "이 PC에서 Agent CLI Hub 프로그램 파일을 제거합니다." "제거"
  !insertmacro Label 112 28 15 1 "제거 위치"
  ${NSD_CreateText} 0 0 100% 20u "$INSTDIR"
  Pop $0
  SendMessage $0 ${EM_SETREADONLY} 1 0
  HubUI::Control /NOUNLOAD $0 0 148 420 34 14 4
  !insertmacro Label 225 28 15 1 "사용자 데이터는 유지됩니다"
  !insertmacro Label 262 66 14 2 "프로젝트, 설정과 업로드한 파일은 남습니다.$\r$\n작업을 저장하고 Hub를 종료한 뒤 진행하세요."
  nsDialogs::Show
FunctionEnd

Function un.Progress
  SetAutoClose true
  HubUI::Progress /NOUNLOAD "Hub 제거 중"
FunctionEnd

Function un.Finished
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
  !insertmacro Screen "제거 완료" "Agent CLI Hub 프로그램 파일을 제거했습니다." "닫기"
  !insertmacro Label 124 27 15 1 "보관된 데이터"
  !insertmacro Label 160 94 15 2 "기존 프로젝트, 설정과 업로드한 파일은 그대로 남아 있습니다."
  nsDialogs::Show
FunctionEnd
