import {avatar} from './integrated-avatar.js'
export const $=id=>document.getElementById(id)
export const names={codex:'Codex',claude:'Claude',agy:'AGY',Dots:'Dots',Muse:'Muse',Pickle:'피클',duet:'Claude Duet',grok:'Grok Bot',bird:'네이버 버드'}
export function choices(value){
  const select=document.createElement('select')
  for(const [key,label] of Object.entries(names))select.add(new Option(label,key))
  select.value=value
  return select
}
export let syncFollow=()=>{}
function depth(text){
  const q=text.trim().replace(/\s+/g,' ')
  if(!q||/간단|짧게|한 줄|한줄|요약만|빠르게|brief|quick/i.test(q))return [1,'간단한 의견']
  if(/최종\s*검증|끝까지\s*검토|철저히\s*검증|심층\s*검증|최대한\s*깊게|검증까지/.test(q))return [6,'최종 검증']
  if(/실행\s*계획|도입\s*계획|구현\s*계획|로드맵|실행\s*순서|단계별\s*계획/.test(q))return [5,'실행 계획']
  if(/위험\s*(검토|분석|평가)|리스크\s*(검토|분석|평가)|실패\s*(조건|시나리오)|위험\s*요소/.test(q))return [4,'위험 검토']
  if(/심층|깊이|깊게|정밀|종합 분석|전체 기능|우선순위|트레이드오프|아키텍처|장단점|리스크|위험|deep dive|trade-?offs?/i.test(q))
    return [3,'대안 비교']
  if(/분석|비교|검토|반론|개선|원인|전략|해결|설계|대안|문제|review|compare|analy[sz]e/i.test(q)||q.length>=40)
    return [2,'반론 검토']
  return [1,'의견 교환']
}
export function setup(start,preview){
  const f=$('flowForm'),e=f.elements
  const storage='relay.integrated.teams.v2'
  const presets=new Map([
    ['통합 기획',['Dots','codex','Muse','claude']],
    ['Claude × Codex 2인 팀',['claude','codex','claude','claude']],
    ['기획 · 교차 검토',['claude','codex','agy','claude']],
    ['콘텐츠 제작',['Dots','Muse','claude','Pickle']],
    ['기술 설계서',['agy','claude','codex','agy']],
    ['닷 · Muse 협업',['Dots','Muse','Dots','Dots']],
    ['비서 협업',['duet','grok','duet','duet']]
  ])
  const keys=['조사','작성','중간','최종']
  const titles=['자료 조사','결과물 작성','G1 중간 검수','G2 최종 검수']
  const saved=new Map()
  const valid=a=>Array.isArray(a)&&a.length===4&&a.every(k=>Object.hasOwn(names,k))
  try{
    const data=JSON.parse(localStorage.getItem(storage))
    const legacy=JSON.parse(localStorage.getItem('relay.integrated.roles.v1'))
    for(const [name,t] of Object.entries(data??(valid(legacy)?{'내 조합':{roles:legacy}}:{}))){
      if(!name.trim()||name.length>32||presets.has(name)||name==='직접 설정'||!valid(t?.roles))continue
      saved.set(name,t)
      presets.set(name,t.roles)
    }
  }catch{}
  for(const title of presets.keys())e.preset.add(new Option(title,title))
  const fields=keys.map((k,i)=>{
    const label=document.createElement('label'),s=choices('codex')
    label.textContent=titles[i]
    label.prepend(avatar(s.value))
    label.append(s)
    s.onfocus=()=>profile(s.value,i)
    $('flowRoles').append(label)
    return s
  })
  const current=()=>fields.map(s=>s.value)
  function profile(name,slot){
    const el=$('flowProfile')
    if(!el)return
    const index=selected.indexOf(name)
    const role=talk?(index<0?'참여 후보':index===0?'첫 의견 · 최종 정리':(index+1)+'번째 의견'):titles[slot]
    const source=cli(name)?'Hub · 자동 호출 설정 적용':({
      Dots:'기본 대화',Muse:'선택한 계정의 대화',Pickle:'작업함 · 답변 대기',
      bird:'웹 작업함 · 전송 승인 필요',grok:'MCP 작업함',duet:'전용 Chrome 대화'
    })[name]
    const info=document.createElement('div')
    const title=document.createElement('strong'),note=document.createElement('small')
    title.textContent=names[name]+' · '+role
    note.textContent=source
    info.append(title,note)
    el.replaceChildren(avatar(name),info)
    el.hidden=false
  }
  const cli=k=>['codex','agy','claude'].includes(k)
  const people=[]
  const selectedKey='relay.discussion.checked.v1'
  let selected=[]
  try{
    const saved=JSON.parse(localStorage.getItem(selectedKey))
    if(Array.isArray(saved))selected=[...new Set(saved.filter(k=>Object.hasOwn(names,k)))].slice(0,4)
  }catch{}
  function remember(){
    try{localStorage.setItem(selectedKey,JSON.stringify(selected))}catch{}
  }
  for(const [name,title] of Object.entries(names)){
    const box=document.createElement('input'),label=document.createElement('label')
    box.type='checkbox'
    box.value=name
    box.onchange=()=>{
      selected=selected.filter(k=>k!==name)
      if(box.checked)selected.push(name)
      remember()
    }
    box.checked=selected.includes(name)
    box.onfocus=()=>profile(name)
    label.onmouseenter=()=>{if(!box.disabled)profile(name)}
    const order=document.createElement('small')
    order.setAttribute('aria-hidden','true')
    label.append(box,order,avatar(name),title)
    $('flowPeople').append(label)
    people.push(box)
  }
  function choose(list){
    selected=list.slice()
    for(const box of people)box.checked=selected.includes(box.value)
    remember()
  }
  function quick(){
    const cfg=policy?.config
    const limit=cfg?Math.min(cfg.maxCallsPerSession,cfg.maxCallsPerDay-policy.dailyCount):3
    const allowed=people.map(b=>b.value).filter(k=>cli(k)&&(!cfg||cfg.mode!=='off'&&cfg.allowedAgents.includes(k)))
    const web=['Dots','Muse']
    const available=[...allowed.slice(0,Math.max(0,limit-1)),...web]
    const trio=available.slice(0,3)
    if(trio.every(cli)&&limit<4)trio[2]='Dots'
    const teams=[available.slice(0,2),web,trio]
    $('flowQuick').replaceChildren()
    const shown=new Set()
    for(const team of teams){
      if(shown.has(team.join()))continue
      shown.add(team.join())
      const button=document.createElement('button')
      button.type='button'
      button.dataset.people=team.join()
      button.textContent=team.map(k=>names[k]).join(' + ')
      button.onclick=()=>{choose(team);notice()}
      $('flowQuick').append(button)
    }
  }
  const placeholder=e.goal.placeholder
  let talk=false,policy
  function mode(on){
    talk=on
    if(on)quick()
    $('flowTalk').setAttribute('aria-pressed',String(on))
    $('flowWrite').setAttribute('aria-pressed',String(!on))
    for(const el of f.querySelectorAll('[data-write]'))el.hidden=on
    $('flowMembers').hidden=!on
    $('flowGoalLabel').textContent=on?'토의 주제':'작업 목표'
    e.goal.placeholder=on?'예: 허브에서 설정을 줄이고 더 쉽게 쓸 방법은?':placeholder
    e.goal.rows=on?3:4
    e.goal.oninput()
    f.querySelector('.primary').textContent=on?'토의 시작':'작업 시작'
    notice()
  }
  e.goal.oninput=()=>{
    $('flowExample').hidden=!talk||!!e.goal.value.trim()
    if(talk&&e.rounds.value==='auto')notice()
  }
  $('flowExample').onclick=()=>{
    if(!e.goal.value.trim())e.goal.value='AI 비서의 전체 기능을 사용자 관점에서 토의해 줘. 불필요한 설정과 빠진 기능을 찾고, 개선 우선순위 3가지와 다른 의견을 정리해 줘.'
    e.goal.oninput()
    e.goal.focus()
  }
  $('flowTalk').onclick=()=>mode(true)
  $('flowWrite').onclick=()=>mode(false)
  function discussion(text){
    const auto=e.rounds.value==='auto'
    const [suggested,reason]=depth(text)
    let rounds=auto?suggested:Number(e.rounds.value)
    const cfg=policy?.config
    const perRound=selected.filter(cli).length
    const summary=Number(cli(selected[0]))
    const limit=cfg?Math.min(cfg.maxCallsPerSession,cfg.maxCallsPerDay-policy.dailyCount):Infinity
    while(auto&&rounds>1&&perRound*rounds+summary>limit)rounds--
    const calls=perRound*rounds+summary
    const prefix=auto?'자동 '+rounds+'회 · '+(rounds<suggested?'호출 한도 반영':reason)+' · ':''
    const estimate=selected.length<2?'체크한 AI만 참여합니다.':
      prefix+selected.length+'명 × '+rounds+'회 + 첫 AI 정리 1회 · 총 '+(selected.length*rounds+1)+'회 호출'
    return {rounds,estimate,blocked:calls>limit}
  }
  syncFollow=()=>{
    const button=$('flowFollow')
    if(!button)return
    const {estimate,blocked}=discussion($('flowQuestion').value)
    button.disabled=talk&&(selected.length<2||blocked)
    button.textContent=talk?'이어서 토의':'참여 AI 선택'
    $('flowRecipients').textContent=!talk?'기능 토의에서 참여 AI를 선택하세요.':
      $('flowSelected').textContent+' · '+estimate+(blocked?' · 호출 한도 초과':' · 기존 주제와 직전 정리도 전달합니다.')
  }
  function notice(event){
    const cfg=policy?.config
    const denied=k=>cli(k)&&cfg&&(cfg.mode==='off'||!cfg.allowedAgents.includes(k))
    const hidden=k=>['bird','duet','grok'].includes(k)&&$(k+'Tab')?.hidden!==false
    const valid=selected.filter(k=>!denied(k)&&!hidden(k))
    if(valid.length!==selected.length)choose(valid)
    const list=talk?selected:current()
    const focus=fields.indexOf(event?.target||document.activeElement)
    if(!talk){
      fields.forEach(s=>{
        if(s.dataset.by!==s.value){
          s.parentElement.querySelector('.flow-avatar').replaceWith(avatar(s.value))
          s.dataset.by=s.value
        }
      })
      const slot=focus<0?0:focus
      profile(fields[slot].value,slot)
    }else{
      const active=people.find(b=>b===document.activeElement&&list.includes(b.value))
      const name=active?.value||list.at(-1)||people.find(b=>!denied(b.value)&&!hidden(b.value))?.value
      if(name)profile(name)
      else $('flowProfile').hidden=true
    }
    const {rounds,estimate}=discussion(e.goal.value)
    for(const box of people){
      const locked=!!denied(box.value)
      box.parentElement.hidden=hidden(box.value)
      const order=list.indexOf(box.value)
      box.nextElementSibling.textContent=locked?'미허용':order>=0?String(order+1).padStart(2,'0')+' · '+(order===0?'정리':'참여'):''
      box.parentElement.toggleAttribute('data-denied',locked)
      box.disabled=locked||(!box.checked&&selected.length>=4)
      box.parentElement.title=locked?'Hub 자동 호출 설정에서 허용하세요.':''
    }
    if(talk){
      $('flowEstimate').textContent=estimate
      $('flowSelected').textContent='참여 AI '+list.length+'/4 · '+(list.map(k=>names[k]).join(' → ')||'2~4명 선택')
      for(const button of $('flowQuick').children)button.setAttribute('aria-pressed',String(button.dataset.people===list.join()))
    }
    $('flowAccount').hidden=!list.includes('Muse')
    const [research,writer,review,final]=list
    const conflict=talk?(list.length<2?'참여할 AI를 2명 이상 선택하세요.':''):writer===review||writer===final?'작성과 검수는 서로 다른 AI를 선택하세요.':
      e.parallel.checked&&research===review?'병렬 분석과 조사는 서로 다른 AI를 선택하세요.':''
    preview(list,!talk&&e.parallel.checked,talk,rounds)
    $('forgetTeam').hidden=!saved.has(e.preset.value)
    const calls=(talk?[...Array(rounds).fill(list).flat(),list[0]]:[research,writer,review,writer,final,...(e.parallel.checked?[review]:[])]).filter(cli)
    const max=calls.length+[writer,final].filter(cli).length
    const blocked=cfg&&(cfg.mode==='off'||calls.some(k=>!cfg.allowedAgents.includes(k))||
      calls.length>cfg.maxCallsPerSession||calls.length+policy.dailyCount>cfg.maxCallsPerDay)
    f.querySelector('.primary').disabled=!!conflict||!!(calls.length&&blocked)
    syncFollow()
    $('flowNotice').textContent=[
      conflict,
      list.some(k=>['bird','duet','grok'].includes(k))?'시작 전에 담당 비서 탭에서 연결하세요. 현재 열린 대화로 작업 내용과 이전 결과를 보냅니다.':'',
      talk?(calls.length?'Hub AI 호출 '+calls.length+'회.':''):calls.length?'Hub AI 호출 '+calls.length+'회 · 재검수 시 최대 '+max+'회.':'',
      !talk&&calls.length&&cfg?'세션 한도 '+cfg.maxCallsPerSession+'회 · 오늘 '+policy.dailyCount+'/'+cfg.maxCallsPerDay+'회 사용.':'',
      calls.length&&blocked?'현재 허용 목록이나 한도를 확인하세요.':'',
      calls.length&&cfg?.mode==='confirm'?'Hub에서 각 호출을 승인하세요.':'',
      list.includes('Dots')?'기본 Dots 대화를 사용합니다.':'',
      list.includes('Muse')?'선택한 Muse 대화를 사용합니다.':'',
      list.includes('Pickle')?'피클은 작업함에서 완료를 기다립니다.':''
    ].filter(Boolean).join(' ')
  }
  if(typeof parent.api==='function')parent.api('/api/delegation/state').then(r=>{
    if(!r.config?.allowedAgents)return
    policy=r
    quick()
    notice()
  }).catch(()=>{})
  f.onchange=notice
  $('assistantOptions')?.addEventListener('click',notice)
  for(const field of fields)field.onchange=()=>{
    if(![...e.preset.options].some(o=>o.value==='직접 설정'))e.preset.add(new Option('직접 설정','직접 설정'))
    presets.set('직접 설정',current())
    e.preset.value='직접 설정'
  }
  e.preset.onchange=()=>{
    fields.forEach((s,i)=>s.value=presets.get(e.preset.value)[i])
    const team=saved.get(e.preset.value)
    e.teamName.value=team?e.preset.value:''
    e.parallel.checked=team?.parallel===true
    if([1,2,3].includes(team?.account))e.muse.value=team.account
    notice()
  }
  e.preset.onchange()
  if(new URLSearchParams(location.search).has('integrated'))mode(true)
  function persist(next){
    try{localStorage.setItem(storage,JSON.stringify(Object.fromEntries(next)));return true}
    catch{$('flowAlert').textContent='브라우저 저장을 허용하세요.';return false}
  }
  $('saveRoles').onclick=()=>{
    const name=e.teamName.value.trim()||'내 조합'
    if(name==='직접 설정'||(presets.has(name)&&!saved.has(name)))
      return $('flowAlert').textContent='기본 팀과 다른 이름을 입력하세요.'
    if(saved.has(name)&&!confirm(name+' 팀 설정을 덮어쓸까요?'))return
    const team={roles:current(),parallel:e.parallel.checked,account:Number(e.muse.value)}
    if(!persist(new Map(saved).set(name,team)))return
    if(!saved.has(name))e.preset.add(new Option(name,name))
    saved.set(name,team)
    presets.set(name,team.roles)
    e.preset.value=name
    e.preset.onchange()
    $('flowAlert').textContent=name+' 팀을 이 브라우저에 저장했습니다.'
  }
  $('forgetTeam').onclick=()=>{
    const name=e.preset.value
    if(!saved.has(name)||!confirm(name+' 팀 설정을 삭제할까요?'))return
    const next=new Map(saved)
    next.delete(name)
    if(!persist(next))return
    saved.delete(name)
    presets.delete(name)
    e.preset.remove(e.preset.selectedIndex)
    e.preset.selectedIndex=0
    e.preset.onchange()
    $('flowAlert').textContent='저장한 팀을 삭제했습니다.'
  }
  f.onsubmit=event=>{
    event.preventDefault()
    if(!e.goal.value.trim())return e.goal.focus()
    const goal=[e.goal.value.trim(),e.target.value&&'대상: '+e.target.value,e.due.value&&'마감: '+e.due.value].filter(Boolean).join('\n')
    if(f.querySelector('.primary').disabled)return
    if(talk){
      return start({op:'start',mode:'discussion',members:selected,rounds:discussion(e.goal.value).rounds,goal:e.goal.value.trim(),account:Number(e.muse.value)})
    }
    start({op:'start',goal,team:e.preset.value,roles:Object.fromEntries(keys.map((k,i)=>[k,fields[i].value])),
      parallel:e.parallel.checked,account:Number(e.muse.value)})
  }
  return question=>{
    if(!talk){mode(true);$('flowMembers').scrollIntoView({block:'center'});return}
    const {rounds,blocked}=discussion(question)
    if(selected.length>=2&&!blocked)return {members:selected,rounds,account:Number(e.muse.value)}
  }
}
