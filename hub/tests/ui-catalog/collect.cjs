const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright')
const {effects,live,standard}=require('../sakuga-preview-cases.cjs')
// Keep Korean catalog titles and usage notes outside the production Settings page.
const labels={
  'fx-blast':['폭발 연기','새 터미널 열기'],
  'fx-blastInk':['잉크 폭발과 파편','캘린더 일정 추가 열기'],
  'fx-blastCloud':['뭉게구름과 연기 고리','첨부 해제'],
  'fx-groundSlamSmoke':['지면 폭발','새 터미널 버튼'],
  'fx-smokePlume':['연기 기둥','터미널 출력 표시 전환'],
  'fx-smokeRingWisp':['연기 고리','토스트·더보기·슬래시 메뉴'],
  'fx-puff':['뭉게 연기','텍스트 입력·SMART 진행'],
  'fx-brakeDust':['제동 먼지','실행 중단'],
  'fx-mechaExhaust':['기계 배기','예제 전용 · 대형 장치 가동 후보'],
  'fx-dialBackfire':['역화','예제 전용 · 다이얼 조작 후보'],
  'fx-burst':['충격파','기본 작업 버튼'],
  'fx-inkBurst':['잉크 폭발','할 일 추가 열기'],
  'fx-impactFlash':['섬광','메시지·코드·터미널 복사'],
  'fx-impactRays':['충격 광선','오늘 날짜로 이동'],
  'fx-shards':['파편','체크박스 선택'],
  'fx-yutaponCubes':['입체 조각','파일 드롭'],
  'fx-pebble':['돌 튀기','일정·날짜 선택'],
  'fx-starNova':['별 폭발','즐겨찾기 전환'],
  'fx-ignitionFlare':['점화','실패한 전송·첨부·검토 재시도'],
  'fx-animeBolt':['애니 번개','메시지에서 대화 분기'],
  'fx-kutsunaBolt':['갈래 번개','오류 알림'],
  'fx-auraSwirl':['회전 오라','승인·입력 대기'],
  'fx-beamJet':['빔 분사','멀티 세션 관제'],
  'fx-kira':['반짝임','작업 완료·파일 첨부'],
  'fx-ring':['타원 고리','단일 항목 선택'],
  'fx-donut':['도넛 고리','음성 입력 전환'],
  'fx-liquidBurst':['물기둥','모바일 새로고침'],
  'fx-splash':['물방울','표시 옵션·캘린더 연동 메뉴'],
  'fx-splashCrown':['왕관 물보라','통합 이벤트 인박스'],
  'fx-windRibbon':['바람 리본','목록 펼치기 · 메시지 되돌리기'],
  'fx-windSpear':['바람 창','캘린더 이전·다음 구간'],
  'fx-capeVortex':['회오리','파일·미리보기·기억 새로고침'],
  'fx-afterimageDash':['질주 잔상','세션 전환'],
  'fx-afterimageRoll':['숫자 잔상','호출 설정 숫자 변경'],
  'fx-smearTrail':['번진 궤적','메시지 인용'],
  'fx-itanoContrail':['비행 궤적','고정 메시지·부모 세션 이동'],
  'fx-zipTail':['상승 꼬리','최신 답변으로 이동'],
  'fx-dialogZipDismiss':['닫기 궤적','서랍·분기 대화상자 닫기'],
  'fx-wob':['흔들림','홈 통계 카드'],
  'fx-scrollUnfurl':['두루마리 펼침','이전 메시지 더 보기'],
  'fx-scrollRollShut':['두루마리 접기','사이드바 접기'],
  'fx-slash':['사선 베기','전송 버튼·체크박스'],
  'fx-slashWrap':['감싸는 베기','작업 파일·산출물 열기'],
  'fx-seamSlash':['수평 베기','선택 상자'],
  'fx-zSlash':['Z자 베기','파일 변경 내역 열기'],
  'fx-dryBrushFangs':['거친 붓질','메시지 편집 시작'],
  'fx-lines':['속도선','추천 칩·슬래시 명령'],
  'fx-ticks':['강조선','일반 클릭·약한 효과'],
  'fx-focusLines':['집중선','명령 팔레트 열기'],
  'fx-suctionLines':['흡입선','인용·명령 칩 해제'],
  'fx-sfx':['만화 효과음','만화 효과음 글자'],
  'toggle':['스위치','진행 보고 · 만화적 표현 · 화면 이동 스위치'],
  'button':['기본 버튼','AI 간 호출 · 정책 저장'],
  'secondary':['보조 버튼','프로젝트 기억 · 용량 새로고침'],
  'agent-status':['AI 작업 상태','AI 응답 상태'],
  'composer':['메시지 작성','대화 입력 영역'],
  'input':['입력창','검색·텍스트 입력'],
  'checkbox':['체크박스','AI 간 호출 · 사용할 AI'],
  'radio':['라디오 버튼','단일 선택 버튼'],
  'select':['선택 메뉴','알림음과 진동 드롭다운'],
  'slider':['슬라이더','패널 폭 조절'],
  'segmented':['분할 선택','AI 간 호출 권한 · 세션 실행 화면'],
  'tabs':['탭','화면 전환 탭'],
  'progress':['진행률','프로젝트 카드 완료율'],
  'command':['명령 팔레트','빠른 이동 및 검색'],
  'copy':['복사','메시지·코드 복사'],
  'dropzone':['드롭 영역','파일 변환기 · 파일 선택과 드롭'],
  'pull-refresh':['세션 새로고침','모바일 세션 새로고침'],
  'swipe-deck':['카드 넘기기','모바일 메시지 밀기'],
  'accordion':['아코디언','접이식 정보'],
  'dialog':['대화상자','대화상자와 서랍'],
  'popover':['팝오버','추가 작업·슬래시 메뉴'],
  'toast':['알림','단일 상태 알림'],
  'notify-stack':['알림 모음','알림 여러 개'],
  'tooltip':['도움말','세션 도움말·코드 미리보기'],
  'sortable':['드래그 정렬','사이드바 세션·그룹 정렬'],
  'hold-button':['길게 누르기','파일 링크 길게 누르기'],
  'stepper':['숫자 증감','AI 호출 한도 증감'],
  'dial':['다이얼','홈 · GPU 목록 · 장치 상세의 사용률 계기판 (RPM)'],
  'otp':['인증 번호 예제','Delta Hub 인증번호'],
  'rating':['평점','스킬 평가 품질 점수'],
  'star-rating':['별점','프로젝트 코드 건강도 점수'],
}
const examples=[...effects,...live,...standard].map(id=>{
  const [title,usage]=labels[id]
  const group=live.includes(id)?'실제 컴포넌트 · ':standard.includes(id)?'허브 기본 UI · ':''
  const note=usage.startsWith('예제 전용')?usage:'적용 위치 · '+group+usage
  return [id,title,note]
})
if(new Set(examples.map(([id])=>id)).size!==82)throw Error('Missing Sakuga samples')
const dir=path.resolve(process.argv[2])
const trial=process.argv[3]==='--trial'
const write=(name,data)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(data))
fs.mkdirSync(dir,{recursive:true})
;(async()=>{
  const fixture=await require('../browser-fixture')({list:()=>[],hidden:()=>new Set()})
  const b=await chromium.launch({args:['--disable-gpu']})
  try{
    for(const mode of process.argv.slice(trial?4:3)){
      const [size,theme]=mode.split('-'),width=+size
      const p=await b.newPage({serviceWorkers:'block',viewport:{width,height:width>500?900:844},hasTouch:width<500,isMobile:width<500})
      p.setDefaultTimeout(9000)
      const pages=[],errors=new Set()
      p.on('pageerror',e=>errors.add(e.message.slice(0,70)))
      p.on('console',m=>{if(m.type()==='error')errors.add(m.text().split('?')[0].slice(0,70))})
      await require('./mock.cjs')(p,fixture.url,theme)
      if(!trial)write('examples.json',examples)
      const shot=async(name,frame=p)=>{
        await p.mouse.move(0,0)
        await p.waitForTimeout(380)
        if(await p.evaluate(()=>document.documentElement.dataset.theme)!==theme)throw Error('Wrong theme: '+mode+' '+name)
        if(trial){
          const result=await require('./actions.cjs')(frame,width<500)
          pages.push({name,...result})
          write(mode+'-trial.json',pages)
          console.log(mode,pages.length,result.pass,result.failed.length)
          if(result.failed.length)process.exitCode=1
          return
        }
        const rows=await frame.evaluate(require('./measure.cjs'))
        const pic=await p.screenshot({type:'png',caret:'hide'})
        pages.push({name,width,theme,rows,pic:pic.toString('base64')})
        console.log(mode,name,rows.length)
      }
      try{
        await require('./screens.cjs')(p,shot)
        await require('./project.cjs')(p,shot)
        await require('./wiki.cjs')(p,shot)
        if(fs.existsSync(path.join(__dirname,'relay.cjs')))await require('./relay.cjs')(p,shot)
      }finally{
        if(!trial)write(mode+'.json',pages)
        console.log('page errors',Array.from(errors))
      }
      if(errors.size)process.exitCode=1
      await p.close()
    }
  }finally{await b.close();await fixture.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
