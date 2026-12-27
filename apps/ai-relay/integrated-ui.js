import {$,setup,reviewOptions} from './integrated-form.js'
import {paint,record,missionReport,missionKey,regular,ready,objective,missionRunner} from './integrated-board.js'

export function mount(key){
  let job={},pending=false,queued,timer,version,preview
  const alert=$('flowAlert')
  const manager=supervisor(key)
  const activate=mission(manager)
  async function request(value={}){
    if(pending){
      if(['stop','pause','finish'].includes(value.op)&&queued?.op!=='stop')queued={op:value.op,id:job.id}
      else if(value.op)alert.textContent='상태 확인 중입니다. 잠시 후 다시 눌러 주세요.'
      return
    }
    if(value.op==='follow'&&!value.members){
      const team=selectedTeam(value.question)
      if(!team)return
      value={...value,...team}
    }
    if(value.op==='start'&&job.id&&!confirm('최근 작업 기록을 새 작업으로 바꿀까요? 필요한 결과를 먼저 저장하세요.'))return
    clearTimeout(timer)
    pending=true
    if(value.op)alert.textContent=''
    const field=$('flowForm').querySelector('fieldset')
    try{
      const r=await fetch('./api',{method:'POST',headers:{'x-token':key,'x-ai-relay':'1','x-ai-workflow':'1','content-type':'application/json'},
        body:JSON.stringify({action:'integrated',value:{...value,id:job.id,options:!value.op}}),signal:AbortSignal.timeout(12000)})
      const data=await r.json()
      if(!r.ok||data.error)throw Error(data.error||'Hub와 AI Relay 버전을 확인하세요.')
      if(!value.op)reviewOptions(data.reviewLimit??null)
      if(!value.op&&manager.connect(data.missionApi)&&!$('mission').hidden)void activate()
      delete data.missionApi
      delete data.reviewLimit
      const hash=JSON.stringify(data)
      job=data
      if(version!==hash){paint(job.id?job:{preview},request);version=hash}
      if(['start','resume','follow','improve'].includes(value.op))$('integratedPanel').scrollTop=0
    }catch(e){alert.textContent=e.message+' · 새로고침으로 수신 여부를 확인하세요.'}
    finally{
      pending=false
      field.disabled=!!job.running
      const control=queued
      queued=null
      if(control&&control.id===job.id&&job.running&&!job.stop)void request(control)
      else if(job.running)timer=setTimeout(()=>{if(!$('integratedPanel').hidden)request()},1800)
    }
  }
  const selectedTeam=setup(request,(roles,parallel,talk)=>{
    const [research,writer,review,final]=roles
    const pairs=[['자료 조사',research],['초안 작성',writer],['G1 중간 검수',review],['최종본 작성',writer],['G2 최종 검수',final]]
    if(parallel)pairs.splice(1,0,['독립 분석',review])
    preview=talk?[...roles.map((by,i)=>({by,title:i?'의견 교환':'첫 의견'})),{title:'토의 정리',by:roles[0]}]
      :pairs.map(([title,by])=>({title,by}))
    if(!job.id)paint({preview,goal:talk?'토의할 주제를 적고 시작하세요.':''},request)
  })
  $('flowRefresh').onclick=()=>{alert.textContent='';request()}
  $('flowDownload').onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([record(job)],{type:'text/markdown'}))
    a.download='AI-Relay-'+job.id+'.md'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  }
  $('flowMemory').onclick=()=>{
    const text=record(job)
    if(typeof parent.openProjectMemory!=='function'||typeof parent.openFolderPickerDialog!=='function'){
      alert.textContent='Hub에서 프로젝트 기억을 열거나 Markdown으로 받으세요.'
      return
    }
    parent.openFolderPickerDialog('',cwd=>parent.openProjectMemory(cwd,text,'AI Relay '+job.id))
  }
  return ()=>{
    if(!$('mission').hidden)activate()
    return request()
  }
}

const get=path=>parent.api(path,{requireOk:true,signal:AbortSignal.timeout(10000)})
const sessions=async()=> (await get('/api/overview')).terms.filter(regular)

async function sendGoal(t,op){
  const text=op==='start'?'/goal '+objective($('missionGoal').value,$('missionScope').value):'/goal '+op
  const target=(await sessions()).find(s=>missionKey(s)===missionKey(t))
  if(!target)throw Error('작업 세션이 변경됐습니다. 다시 선택하세요.')
  if(op==='open')return parent.select({kind:'term',id:target.id},'chat')
  if(target.needsInput||target.responseKind||target.startupBlock||target.inputDraft||target.queuedChatCount)
    throw Error('세션에서 대기 중인 입력이나 승인을 먼저 확인하세요.')
  if(op==='start'||op==='resume'){
    const {config}=await get('/api/delegation/config')
    const policy=config.relay||config
    if(!['auto','confirm'].includes(policy.mode)||!policy.allowedAgents?.includes('codex'))throw Error('작성 · 검수의 AI Relay 참여 설정에서 Codex를 허용하세요.')
    if(!ready(target))throw Error('작업 중이거나 입력 대기 중입니다. 세션을 확인하세요.')
  }
  const deliveryId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
  const result=await parent.api('/api/term/send',{method:'POST',requireOk:true,signal:AbortSignal.timeout(60000),
    body:{id:target.id,expectedStartedAt:target.startedAt,text,deliveryId,nativeSlash:true,submit:true,queueIfBusy:false}})
  if(!result?.ok||result.queued)throw Error('명령 수신을 확인하지 못했습니다.')
}

function supervisor(key){
  const name='relay.mission.watch.v1'
  let server,ticking=false
  const read=()=>JSON.parse(localStorage.getItem(name)||'null')
  const local=missionRunner({read,write:j=>j?localStorage.setItem(name,JSON.stringify(j)):localStorage.removeItem(name),
    api:(path,body)=>body?parent.api('/api/'+path,{method:'POST',body,requireOk:true,signal:AbortSignal.timeout(60000)}):get('/api/'+path)})
  const lock=fn=>{
    if(!navigator.locks||!crypto.subtle)throw Error('이 연결에서는 지속 관리를 지원하지 않습니다. 허브 PC의 localhost에서 여세요.')
    return navigator.locks.request(name,fn)
  }
  async function check(){
    if(ticking)return
    ticking=true
    try{
      const j=read()
      if(j&&!j.paused&&Date.now()>=(j.nextAt||j.sentAt+10000))await lock(local.tick)
    }catch{}finally{ticking=false}
  }
  async function run(value={}){
    if(read()||server===false)return value.op?lock(()=>local.act(value)):value.restore?local.restore():local.state()
    if(server===undefined){
      if(value.op)throw Error('허브 연결을 확인하세요.')
      return null
    }
    const r=await fetch('./api',{method:'POST',headers:{'x-token':key,'x-ai-relay':'1','x-ai-workflow':'1','content-type':'application/json'},
      body:JSON.stringify({action:'mission',value}),signal:AbortSignal.timeout(value.op?65000:10000)})
    const data=await r.json()
    if(!r.ok||data.error||!Object.hasOwn(data,'job'))throw Error(data.error||'지속 관리 상태를 확인하세요.')
    return data.job
  }
  return {run,
    connect(version){
      if(server===undefined)setInterval(check,10000)
      const changed=server!==(version===1)
      server=version===1
      return changed
    },
    get host(){
      if(read()||server===false)return '현재 버전에서는 이 릴레이 탭을 열어 둬야 다음 작업이 시작됩니다.'
      return server?'화면을 닫아도 허브와 릴레이가 켜져 있으면 이어갑니다.':'허브 연결 확인 중입니다.'
    }
  }
}

function mission(manager){
  const form=$('mission'),pick=$('missionTarget'),state=$('missionState'),watch=$('missionWatch')
  const notice=$('missionNotice'),progress=$('missionProgress'),hint=$('missionHint'),initial=hint.textContent
  const storage='relay.mission.target.v1'
  let saved,active,items=[],timer,generation=0,busy=false,job
  try{saved=JSON.parse(localStorage.getItem(storage))}catch{}
  const labels={start:'목표 맡기기',pause:'일시정지',resume:'이어가기',clear:'목표 해제',check:'지금 확인'}
  const fill=(el,value)=>{if(el.textContent!==value)el.textContent=value}
  function draw(){
    const key=pick.value,t=active,managed=job&&job.key===key
    const pinned=t&&saved?.key===key,paused=managed?job.paused:saved?.op==='pause'
    if(managed)watch.checked=true
    else if(pinned)watch.checked=false
    watch.disabled=!!(busy||job||pinned)
    const watching=managed||watch.checked&&!pinned
    $('missionAccess').hidden=!watching||!!(managed&&!paused)
    const revise=managed&&job.paused&&job.revise
    for(const input of [$('missionGoal'),$('missionScope')])input.readOnly=!!(pinned||managed&&!revise)
    $('missionStart').disabled=!t||!ready(t)||busy||!!pinned||!!(managed&&!revise)||!!(watching&&!t.sessionId)
    $('missionStart').hidden=!!(pinned||managed&&!revise)
    fill($('missionStart'),revise?'조건을 보완해 다시 맡기기':watching?'지속 관리 시작':'목표 맡기기')
    form.classList.toggle('tracking',!!(pinned||managed))
    fill(hint,watching?manager.host+' 새 진전이 있으면 이어가고, 달성 후에도 변화를 확인합니다. 종료할 때까지 AI 사용량이 발생합니다.':initial)
    $('missionOpen').disabled=!t||busy
    $('missionCheck').hidden=!managed||!job.nextAt||!!paused
    $('missionPause').hidden=!(pinned||managed)||!!paused
    $('missionResume').hidden=!(pinned||managed)||!paused||!!revise
    $('missionClear').hidden=!(pinned||managed)
    fill($('missionClear'),managed?'관리 종료':'목표 해제')
    const info=managed?paused?'관리 멈춤 · '+paused+(revise?' 목표와 조건을 보완해 다시 맡길 수 있습니다.':''):job.nextAt?
      ({대기:'변화 대기',진행:'다음 행동 준비',달성:'달성 보고 · 재점검 예정'}[job.stage]||'대기'):'지속 관리 · 실행 결과 확인 중':
      pinned?labels[saved.op]+' 요청 전달됨':!t?
      (items.length?'작업할 세션을 선택하세요.':'허브에서 일반 Codex 세션을 먼저 열어 주세요.'):
      watching&&!t.sessionId?'대화 기록이 있는 세션을 선택하세요.':
      ready(t)?'목표를 맡길 수 있습니다.':'진행 중인 작업이나 입력 요청을 확인하세요.'
    fill(state,info)
    if(managed){
      fill(progress,!paused&&job.nextAt?'다음 확인 · '+new Date(job.nextAt).toLocaleString('ko-KR'):'')
    }
    $('missionResult').hidden=!(managed&&job.report)
    fill($('missionProof'),managed&&job.report?[job.report.proof,job.report.checks].filter(Boolean).join('\n'):'')
    fill($('missionNext'),managed&&job.report?.next||'')
  }
  function render(){
    const seq=++generation
    active=items.find(s=>missionKey(s)===pick.value)
    $('missionPath').textContent=active?.cwd||''
    if(!job&&saved?.key===pick.value)watch.checked=false
    clearTimeout(timer)
    progress.textContent=progress.dataset.last=''
    draw()
    const current=()=>seq===generation&&!busy
    async function refresh(){
      if(seq!==generation||form.hidden)return
      if(current()&&!document.hidden&&!$('integratedPanel').hidden){
        if(job){
          try{
            const updated=await manager.run()
            if(current()){
              if(!updated||updated.key!==job.key)return load()
              job=updated
              draw()
              notice.textContent=''
            }
          }catch{if(current())notice.textContent='관리 상태를 불러오지 못했습니다. 새로고침하세요.'}
        }else if(active&&!watch.checked)await missionReport(active,saved?.key===pick.value?saved.previous:'',current,saved?.key===pick.value&&saved.op)
      }
      if(seq===generation&&!form.hidden)timer=setTimeout(refresh,5000)
    }
    void refresh()
  }
  async function load(){
    if(busy)return
    busy=pick.disabled=true
    notice.textContent=''
    try{
      const [list,managed]=await Promise.all([sessions().catch(()=>[]),manager.run({restore:true})])
      items=list
      job=managed
      const previous=job?.key||pick.value||saved?.key
      pick.replaceChildren(new Option('작업 세션 선택',''),...items.map(t=>
        new Option((t.customTitle||t.title||'Codex')+' · '+t.id+(ready(t)?'':' · 사용 중'),missionKey(t))))
      if(job&&!items.some(t=>missionKey(t)===job.key))pick.add(new Option('연결된 세션 확인 필요',job.key))
      pick.value=Array.from(pick.options).some(o=>o.value===previous)?previous:''
      busy=false
      pick.disabled=!!job
      render()
    }catch{
      busy=pick.disabled=false
      items=[]
      pick.replaceChildren(new Option('세션 목록 확인 필요',''))
      render()
      state.textContent='허브에서 실행 중인 세션을 확인할 수 없습니다.'
    }
  }
  async function act(op){
    const managed=!!job||op==='start'&&watch.checked
    if(busy||!active&&!job||op==='start'&&$('missionStart').disabled)return
    const title=managed&&op==='start'?$('missionStart').textContent:managed&&op==='clear'?'관리 종료':labels[op]
    const detail=managed?(op==='start'?manager.host+' 선택한 세션에서 확인 없이 다음 작업을 계속 실행하며 AI 사용량이 발생합니다. 시작할까요?':
      op==='pause'||op==='clear'?'추가 요청을 멈출까요? 이미 전달한 작업은 중단되지 않습니다.':'지속 관리를 이어갈까요?'):
      op==='start'?'기존 목표가 바뀔 수 있습니다. 이 세션의 도구와 권한으로 목표를 수행할까요?':
      op==='clear'?'이 세션의 현재 목표를 해제할까요? 이미 수행한 행동은 취소되지 않습니다.':'계속할까요?'
    if(op!=='open'&&!confirm(pick.selectedOptions[0].text+' · '+title+'\n'+detail))return
    busy=pick.disabled=watch.disabled=true
    const previous=op==='start'?progress.dataset.last:saved?.previous
    notice.textContent=''
    state.textContent='세션 확인 중…'
    try{
      if(managed&&op!=='open'){
        job=await manager.run(op==='start'?{op:job?'revise':'start',key:missionKey(active),id:job?.id,sid:active.sessionId,goal:$('missionGoal').value,scope:$('missionScope').value}:
          {op,key:job.key,id:job.id})
      }else{
        await sendGoal(active,op)
        if(op!=='open'){
          saved=op==='clear'?null:{key:missionKey(active),op,previous}
          try{localStorage.setItem(storage,JSON.stringify(saved))}catch{}
        }
      }
      busy=false
      pick.disabled=!!job
      render()
      if(op==='start')$('integratedPanel').scrollTop=0
      if(op==='clear')state.textContent=managed?'지속 관리를 종료했습니다.':'목표 해제 요청을 전달했습니다.'
    }catch(e){
      busy=false
      if(managed)await load()
      pick.disabled=!!job
      watch.disabled=!!job||saved?.key===pick.value
      const msg=/^[가-힣]/.test(e.message)?e.message:'수신 여부를 확인할 수 없습니다. 다시 보내기 전 작업 세션을 확인하세요.'
      if(managed){
        notice.textContent=msg
        notice.scrollIntoView({block:'nearest'})
      }
      else state.textContent=msg
    }
  }
  $('flowExecute').onclick=()=>{
    form.hidden=false
    $('flowLayout').hidden=$('flowStatus').hidden=$('flowAlert').hidden=true
    for(const btn of document.querySelectorAll('.flow-modes button'))btn.setAttribute('aria-pressed',String(btn.id==='flowExecute'))
    load()
  }
  $('missionAccess').onclick=()=>{
    $('flowWrite').click()
    $('flowAccess').open=true
    $('flowMode').focus()
    $('flowAccess').scrollIntoView({block:'center'})
  }
  form.onsubmit=e=>{e.preventDefault();act('start')}
  pick.onchange=watch.onchange=()=>{notice.textContent='';render()}
  $('missionRefresh').onclick=load
  for(const op of ['open','pause','resume','clear','check'])$('mission'+op[0].toUpperCase()+op.slice(1)).onclick=()=>act(op)
  return load
}
