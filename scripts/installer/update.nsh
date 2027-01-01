Var Updating
Var Previous

Function .onInit
  IfSilent done
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  StrCmp $0 "" done
  IfFileExists "$0\agent-cli-hub.exe" 0 done
  IfFileExists "$0\runtime\hub-server.exe" +2
  IfFileExists "$0\hub\server.js" 0 done
  StrCpy $INSTDIR $0
  StrCpy $Updating 1
  ReadRegStr $Previous HKCU "${REGKEY}" "DisplayVersion"
  done:
FunctionEnd

Function CheckOutput
  System::Call 'kernel32::GetFileAttributesW(w r0)i.r1'
  StrCmp $1 -1 done
  IntOp $1 $1 & 0x400
  StrCmp $1 0 done
  MessageBox MB_OK|MB_ICONSTOP "연결된 폴더에는 설치할 수 없습니다. $0" /SD IDOK
  Abort
  done:
FunctionEnd

Function CheckTarget
  HubUI::Preflight /NOUNLOAD "$INSTDIR" "$Updating"
  Pop $0
  StrCmp $0 "" done
  MessageBox MB_OK|MB_ICONSTOP "설치 대상을 확인할 수 없습니다. 사용 중인 파일, 폴더 연결과 쓰기 권한을 확인하세요.$\r$\n$0" /SD IDOK
  SetErrorLevel 13
  Abort
  done:
FunctionEnd

Function CheckFile
  HubUI::Same /NOUNLOAD "$OUTDIR"
  Pop $0
  StrCmp $0 -1 0 done
  MessageBox MB_OK|MB_ICONSTOP "파일을 확인할 수 없습니다. 폴더 권한과 실행 중인 Hub를 확인하세요. $OUTDIR" /SD IDOK
  Abort
  done:
FunctionEnd

!macro Available FILE
  ${If} ${FileExists} "$INSTDIR\${FILE}"
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\${FILE}",i 0x40000000,i 0,p 0,i 3,i 0,p 0)p.r0'
    ${If} $0 == -1
      MessageBox MB_OK|MB_ICONEXCLAMATION "Hub가 실행 중이거나 쓰기 권한이 없습니다. 작업을 저장하고 Hub를 종료한 후 다시 시도하세요." /SD IDOK
      SetErrorLevel 13
      Abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0)'
  ${EndIf}
!macroend

!macro CheckHubFilesAvailable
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
!macroend

Function RemoveHub
  Pop $0
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  StrCmp $0 $INSTDIR 0 failed
  IfFileExists "$INSTDIR\Uninstall.exe" 0 failed
  ClearErrors
  Exec '"$INSTDIR\Uninstall.exe"'
  IfErrors failed
  Quit
  failed:
  MessageBox MB_OK|MB_ICONEXCLAMATION "제거 프로그램을 찾을 수 없습니다. 먼저 업데이트로 복구하세요."
FunctionEnd
