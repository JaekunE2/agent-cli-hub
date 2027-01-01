import {avatar} from './integrated-avatar.js'
export const $=id=>document.getElementById(id)
export async function teamRequest(access,action,value,ms=12000){
  const signal=AbortSignal.timeout(ms)
  if(typeof access==='function')return access(action,value,signal)
  const res=await fetch('./api',{method:'POST',headers:{'x-token':access,'x-ai-relay':'1','x-ai-workflow':'1','content-type':'application/json'},
    body:JSON.stringify({action,value}),signal})
  const data=await res.json()
  if(!res.ok)throw Error(data.error||'AI Relay 연결을 확인하세요.')
  return data
}
export const names={codex:'Codex',claude:'Claude',agy:'AGY',Dots:'Dots',Muse:'Muse',Pickle:'피클',duet:'Claude Duet',grok:'Grok Bot',bird:'네이버 버드'}
export function choices(value){
  const select=document.createElement('select')
  for(const [key,label] of Object.entries(names))select.add(new Option(label,key))
  select.value=value
  return select
}
export let syncFollow=()=>{}
export function reviewOptions(max){
  const {continuous,reviewCap,parallel}=$('flowForm').elements
  if(max!==undefined){
    continuous.disabled=!Number.isInteger(max)
    if(continuous.disabled)continuous.checked=false
    else if(reviewCap.max!==String(max)){
      reviewCap.max=max
      reviewCap.value=max
    }
  }
  const enabled=continuous.checked&&!$('flowRepeat').hidden
  $('flowLimit').hidden=!enabled
  reviewCap.disabled=!enabled
  const n=reviewCap.valueAsNumber
  $('flowCost').textContent=continuous.disabled?'허브의 통합 작업 모듈을 갱신한 뒤 사용할 수 있습니다.':
    !enabled?'검수 통과 후에도 새 문제를 찾아 수정하고 다시 검토합니다.':
    !reviewCap.validity.valid?'1~'+reviewCap.max+' 사이의 정수를 입력하세요.':
    '최대 '+(2*n+3+Number(parallel.checked))+'개 답변을 사용합니다. 개선점이 없거나 같은 결과가 반복되면 일찍 멈춥니다.'
}
async function setupAccess(update){
  if(typeof parent.api!=='function')return
  const access=$('flowAccess'),save=$('flowApply'),mode=$('flowMode'),status=$('flowSaved')
  const agents=['codex','claude','agy']
  const boxes=agents.map(key=>{
    const label=document.createElement('label'),input=document.createElement('input')
    input.type='checkbox'
    input.value=key
    label.append(input,names[key])
    $('flowAllowed').append(label)
    return input
  })
  const url='/api/delegation/config'
  function display(config){
    const cfg=config.relay||config
    mode.value=cfg.mode
    for(const box of boxes)box.checked=cfg.allowedAgents.includes(box.value)
    update(cfg)
  }
  access.hidden=false
  save.disabled=true
  try{
    display((await parent.api(url,{requireOk:true})).config)
    save.disabled=false
  }catch{status.textContent='참여 설정을 불러오지 못했습니다. 다시 열어 주세요.';return}
  access.onchange=()=>{status.textContent='저장 전'}
  save.onclick=async()=>{
    save.disabled=true
    const relay={mode:mode.value,allowedAgents:boxes.filter(b=>b.checked).map(b=>b.value)}
    try{
      const {config}=await parent.api(url,{method:'POST',body:{relay},requireOk:true})
      if(!config.relay)throw Error('Hub 서버 업데이트 후 다시 저장하세요.')
      display(config)
      status.textContent='저장했습니다.'
    }catch(e){status.textContent=e.message}
    finally{save.disabled=false}
  }
}
export function setup(start,preview){
  const f=$('flowForm'),e=f.elements
  e.reviewCap.required=true
  e.reviewCap.oninput=()=>reviewOptions()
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
    const source=cli(name)?'AI Relay 참여 설정 적용':({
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
    const allowed=people.map(b=>b.value).filter(k=>cli(k)&&(!cfg||cfg.mode!=='off'&&cfg.allowedAgents.includes(k)))
    const web=['Dots','Muse']
    const available=[...allowed,...web]
    const trio=available.slice(0,3)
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
    $('mission').hidden=true
    $('flowExecute').setAttribute('aria-pressed','false')
    $('flowLayout').hidden=$('flowStatus').hidden=$('flowAlert').hidden=false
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
  }
  $('flowExample').onclick=()=>{
    if(!e.goal.value.trim())e.goal.value='AI 비서의 전체 기능을 사용자 관점에서 토의해 줘. 불필요한 설정과 빠진 기능을 찾고, 개선 우선순위 3가지와 다른 의견을 정리해 줘.'
    e.goal.oninput()
    e.goal.focus()
  }
  $('flowTalk').onclick=()=>mode(true)
  $('flowWrite').onclick=()=>mode(false)
  syncFollow=()=>{
    const button=$('flowFollow')
    if(!button)return
    button.disabled=talk&&selected.length<2
    button.textContent=talk?'이어서 토의':'참여 AI 선택'
    $('flowRecipients').textContent=!talk?'기능 토의에서 참여 AI를 선택하세요.':
      $('flowSelected').textContent+' · 기존 주제와 직전 정리도 전달합니다.'
  }
  function notice(event){
    reviewOptions()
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
    for(const box of people){
      const locked=!!denied(box.value)
      box.parentElement.hidden=hidden(box.value)
      const order=list.indexOf(box.value)
      box.nextElementSibling.textContent=locked?'미허용':order>=0?String(order+1).padStart(2,'0')+' · '+(order===0?'정리':'참여'):''
      box.parentElement.toggleAttribute('data-denied',locked)
      box.disabled=locked||(!box.checked&&selected.length>=4)
      box.parentElement.title=locked?'AI Relay 참여 설정에서 허용하세요.':''
    }
    if(talk){
      $('flowEstimate').textContent=e.adaptive.checked?'새 쟁점이 없거나 반복되면 정리합니다. 답변이 이어지는 동안 사용량이 늘어날 수 있습니다.':'각자 의견을 낸 뒤 정리합니다. 필요할 때 계속 토의할 수 있습니다.'
      $('flowSelected').textContent='참여 AI '+list.length+'/4 · '+(list.map(k=>names[k]).join(' → ')||'2~4명 선택')
      for(const button of $('flowQuick').children)button.setAttribute('aria-pressed',String(button.dataset.people===list.join()))
    }
    $('flowAccount').hidden=!list.includes('Muse')
    const [research,writer,review,final]=list
    const conflict=talk?(list.length<2?'참여할 AI를 2명 이상 선택하세요.':''):writer===review||writer===final?'작성과 검수는 서로 다른 AI를 선택하세요.':
      e.parallel.checked&&research===review?'병렬 분석과 조사는 서로 다른 AI를 선택하세요.':''
    preview(list,!talk&&e.parallel.checked,talk)
    $('forgetTeam').hidden=!saved.has(e.preset.value)
    const calls=list.filter(cli)
    const blocked=calls.some(denied)
    f.querySelector('.primary').disabled=!!conflict||!!(calls.length&&blocked)
    syncFollow()
    $('flowNotice').textContent=[
      conflict,
      list.some(k=>['bird','duet','grok'].includes(k))?'시작 전에 담당 비서 탭에서 연결하세요. 현재 열린 대화로 작업 내용과 이전 결과를 보냅니다.':'',
      calls.length&&blocked?'AI Relay 참여 설정에서 사용할 AI를 확인하세요.':'',
      calls.length&&cfg?.mode==='confirm'?'Hub에서 각 호출을 승인하세요.':'',
      list.includes('Dots')?'기본 Dots 대화를 사용합니다.':'',
      list.includes('Muse')?'선택한 Muse 대화를 사용합니다.':'',
      list.includes('Pickle')?'피클은 작업함에서 완료를 기다립니다.':''
    ].filter(Boolean).join(' ')
  }
  setupAccess(cfg=>{
    policy={config:cfg}
    quick()
    notice()
  })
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
      return start({op:'start',mode:'discussion',members:selected,adaptive:e.adaptive.checked,goal:e.goal.value.trim(),account:Number(e.muse.value)})
    }
    start({op:'start',goal,team:e.preset.value,
      ...(e.continuous.checked?{continuous:true,limit:e.reviewCap.valueAsNumber}:{}),
      roles:Object.fromEntries(keys.map((k,i)=>[k,fields[i].value])),
      parallel:e.parallel.checked,account:Number(e.muse.value)})
  }
  return ()=>{
    if(!talk){mode(true);$('flowMembers').scrollIntoView({block:'center'});return}
    if(selected.length>=2)return {members:selected,adaptive:e.adaptive.checked,account:Number(e.muse.value)}
  }
}
