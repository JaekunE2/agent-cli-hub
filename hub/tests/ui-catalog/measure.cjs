// Only run against the isolated, synthetic Hub fixture.
module.exports = function measure(trial=false) {
  const groups = {
    '스위치':'[role=switch],.sw', '체크박스':'input[type=checkbox]', '라디오':'[role=radio],input[type=radio]',
    '탭':'[role=tab],.seg>button,.tabs>button,.tablist>button,[data-tab],sakuga-segmented>button',
    '선택 메뉴':'select,[role=combobox]', '입력':'input,textarea,[contenteditable=true]',
    '버튼':'button,[role=button]', '링크':'a[href]', '상태':'[role=status],.badge,.pill,[class$="-badge"]',
    '위키 블록':'.wk-widget', '수식':'math', '다이어그램':'.mermaid-host', '코드 블록':'.wiki-layout pre',
    '진행률':'progress,meter,[role=progressbar]', '글꼴':'h1,h2,h3,h4,legend,code,kbd',
    '목록':'summary,.srow,.nav-item,.snav-item,.sgrp-h,.settings-disclosure,[role=option],tr',
    '카드':'article,.msg-bubble,.settings-summary,.h-stat,.app-tile,[class$="-card"]',
    '패널':'dialog,[role=dialog],nav,[role=menu],.drw-panel,[role=toolbar],.toolbar',
    'Sakuga':'[hub],sakuga-toggle,sakuga-agent-status'
  }
  const rows=[]
  const root=[...document.querySelectorAll('dialog[open],.drw-panel:not([hidden])')]
    .filter(el=>el.getClientRects().length&&!el.closest('[inert]')).at(-1)||document
  for(const e of root.querySelectorAll(Object.values(groups).join(','))){
    if(!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue
    const {x,y,width:w,height:h}=e.getBoundingClientRect()
    if(w<3||h<3||x<-.5||y<-.5||x+w>innerWidth+1||y+h>innerHeight+1)continue
    const top=document.elementFromPoint(x+w/2,y+h/2)
    if(!top||!(top.contains(e)||e.contains(top)))continue
    let group=Object.keys(groups).find(k=>e.matches(groups[k]))
    if(e.localName.startsWith('sakuga-'))group='Sakuga'
    if(group==='버튼'&&e.matches('.icon-btn,.ico-btn,button:has(svg):not(:has(span:not(.ico)))')&&!e.innerText.trim())group='아이콘'
    const css=getComputedStyle(e), attr=e.getAttributeNames().find(s=>s.startsWith('data-'))
    const key=e.matches('.wk-widget')?'.wk-widget[data-kind="'+e.dataset.kind+'"]':e.localName+(e.id?'#'+e.id:attr?'['+attr+']':[...e.classList].slice(0,3).map(k=>'.'+k).join(''))
    const state=e.matches(':disabled,[aria-disabled=true]')?'비활성':e.matches('.on,.active,[aria-current=page],[aria-selected=true],[aria-pressed=true],[aria-checked=true],:checked')?'선택':'기본'
    const label=(e.getAttribute('aria-label')||e.title||e.placeholder||(e.matches('input')?e.labels?.[0]?.innerText:e.innerText||e.textContent)||key).trim().replace(/\s+/g,' ').slice(0,54)
    if(trial){
      rows.push({group,key,label,state,target:window.catalogTarget(e)})
      continue
    }
    rows.push({group,key,label,state,box:[x,y,w,h].map(Math.round),...window.catalogStyle(e,css,state)})
  }
  return rows
}
