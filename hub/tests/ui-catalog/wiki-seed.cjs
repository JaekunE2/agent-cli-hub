'use strict'
// Shared documents for the visual comparison and interactive checks.
module.exports=async(p,blocks=false)=>{
  const updatedAt=Date.UTC(2026,11,20)
  const home={id:'home',title:'개발 위키',updatedAt,body:[
    '## 배포 점검','릴리스 전에 [[변경 사항]]을 확인하세요.',
    '- [x] 기존 문서 확인\n- [ ] 변경 이력 검토',
    '| 확인 항목 | 담당 |\n|---|---|\n| 버전 | 개발 |\n| 화면 | 디자인 |',
    '## 검토 기록','이 문서의 이전 버전은 버전 기록에서 열 수 있습니다.'
  ].join('\n\n')}
  const pages=blocks?require('./wiki-pages.cjs').map(([id,title,rows])=>({id,title,parent:'home',updatedAt,
    body:rows.join('\n\n'),format:id==='rich'?'html':'markdown'})):
    [{id:'changes',parent:'home',title:'변경 사항',body:'검토 의견',updatedAt}]
  const index={ok:true,selected:'home',pages:[home,...pages],historyIds:['home'],
    trash:[{id:'old',title:'이전 계획',deletedAt:updatedAt}]}
  await p.route('**/api/session-groups/wiki?*',r=>r.fulfill({json:new URL(r.request().url()).searchParams.has('history')
    ?{versions:[{...home,body:'검토 전'}]}:index}))
  return index
}
