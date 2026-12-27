// The Hub can itself be framed by a different origin during relay fallback.
export function hubWindow(){
  let host=window
  try{
    while(host.parent!==host&&host.parent.location.origin===location.origin)host=host.parent
  }catch{}
  return host
}
const endpoint=new URL('./api',import.meta.url)
async function request(value){
  const r=await fetch(endpoint,{method:'POST',headers:{'x-ai-relay':'1','x-ai-workflow':'1','content-type':'application/json'},
    body:JSON.stringify({action:'team',value})})
  const data=await r.json()
  if(!r.ok)throw Error(data.error||'AI Relay 연결을 확인하세요.')
  return data
}
export const directed=(first,value)=>destination(first,value)===true
function destination(first,value){
  const text=value.trim()
  const peer=first==='Dots'?'뮤즈|muse':'도츠|닷츠|닷스|닷|dots?'
  const recipient=new RegExp('(?:^|[\\s,])(@?)(?:'+peer+')(?![\\w.-])','ig')
  const matches=[...text.matchAll(recipient)]
  const suffix=m=>text.slice(m.index+m[0].length).replace(/\s+/g,'')
  const hit=matches.find(m=>m[1])||matches.find(m=>
    m.index===0&&/^(?:야|아|님|[,，:：])/.test(suffix(m))||
    /^(?:한테|에게|랑|이랑|와|과|하고|에(?!서))/.test(suffix(m)))
  if(!hit)return false
  const tagged=!!hit[1]
  const rest=suffix(hit)
  if(/지(?:마|말|않)|금지|안돼|하지는마|필요없|(?:해|보내|전해)도(?:돼|되)/.test(rest))return false
  if(tagged&&hit.index===0&&text.startsWith('@'))return true
  if(hit.index===0&&/^(?:야|아|님|[,，:：])/.test(rest))return true
  if(/대신|방법|기능|했다|했어|별개|따로|제외|없이|말고|비교|차이|어떻게|(?:작업|대화|논의|연락|검토)한(?:내용|기록|결과)|[?？]$/.test(rest))return false
  if(!/^(?:한테|에게|랑|이랑|와|과|하고|에(?!서))/.test(rest)&&
    !(tagged&&/^(?:전달|전해|보내|물어|요청|부탁)/.test(rest)))return false
  const together=/^(?:이?랑|와|과|하고)(?!의)/.test(rest)
  const instruction=/(?:해봐|해라|하세요|주세요|줘요?|하자|부탁해|해주십시오)[.!~]*$/.test(rest)
  if(together&&(instruction||/(?:고도화|반복검토|계속개선)(?:진행|시작|해)?[.!~]*$/.test(rest)))return true
  if(instruction&&/(?:대화|상의|논의|검토|얘기|이야기)(?:를|을)?하면서/.test(rest))return true
  const addressed=/물어(?:봐|보|줘)|시켜|맡겨|(?:보내|전해)(?:줘|주|봐|라|세요)|(?:인사(?:말)?|전달|요청|부탁|대화|얘기|이야기|지시|상의|논의|검토)(?:를|을)?(?:한번|좀|만)*(?:해|하자|하세요|나눠|건네)/.test(rest)
  if(addressed)return true
  return together||tagged?null:false
}
export const toPickle=text=>/^@(?:피클|pickle)(?:\s|$)/i.test(text.trim())
export function inputHistory(input,read){
  let index=-1,draft='',items=[],changing=false
  const reset=()=>{index=-1;items=[]}
  input.addEventListener('input',()=>{if(!changing)reset()})
  input.addEventListener('keydown',e=>{
    const up=e.key==='ArrowUp'
    if(!up&&e.key!=='ArrowDown'||e.defaultPrevented||e.isComposing||e.keyCode===229||
       e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||input.readOnly||input.selectionStart!==input.selectionEnd)return
    const messages=read().filter(text=>text?.trim()).reverse()
    if(index>=0&&(input.value!==items[index]||messages.length!==items.length||messages.some((v,i)=>v!==items[i])))reset()
    if(index<0&&(!up||input.value.slice(0,input.selectionStart).includes('\n')))return
    if(index<0){items=messages;draft=input.value}
    if(!items.length)return
    e.preventDefault()
    index=Math.min(items.length-1,index+(up?1:-1))
    input.value=index<0?draft:items[index]
    input.setSelectionRange(input.value.length,input.value.length)
    changing=true
    try{input.dispatchEvent(new Event('input',{bubbles:true}))}finally{changing=false}
  })
}

function pendingMuse(input,text,legacy){
  const log=document.querySelector('main')
  const row=document.createElement('article'),title=document.createElement('b'),body=document.createElement('span')
  row.className='mine'
  row.dataset.pending='true'
  title.textContent='나 · 전송 중'
  body.textContent=text
  row.append(title,body)
  log.querySelector('#empty')?.remove()
  log.append(row)
  log.scrollTop=log.scrollHeight
  if(legacy){
    input.value=''
    input.style.height=''
    const observer=new MutationObserver(()=>{
      if(input.disabled&&!row.nextElementSibling)return
      row.remove()
      if(input.disabled)return
      observer.disconnect()
      if(!input.value&&document.querySelector('#login')?.hidden===false)input.value=text
    })
    observer.observe(input,{attributes:true,attributeFilter:['disabled']})
    observer.observe(log,{childList:true})
  }
  return row
}

// A peer's final answer belongs in the originating chat, not in its input or provider history.
function messageText(body){
  return body?.dataset.originalText??body?.textContent
}

export function retryRequest(text){
  const value=text.trim().replace(/\s+/g,'').replace(/[.!]+$/,'')
  if(/^(?:(?:수정|수리|복구|재시작|연결)(?:을|를)?(?:했는데|했어|했으니|됐어)|(?:수신|연결)확인(?:했어|됐어|완료)|(?:계속)?릴레이오류가발생합니다)[.,!]*(?:이거|그거)?(?:그냥|다시|이제)(?:해|해봐|해주세요|해줘|보내줘|진행해)$/.test(value))return true
  if(/^(?:다시|한번더)(?:전달|전송)하면서(?:계속|지속적으로)?(?:고도화|보완|수정|개선|검토|확인)해(?:줘|주세요|봐)(?:계속|지속적으로)?$/.test(value))return true
  return /^(?:그거|그걸|이거|이걸|그대로)?(?:다시|한번더)?(?:좀)?(?:(?:보내|전해)(?:줘|주세요|봐|라|세요)?|(?:전달|재전송|전송)(?:해|해줘|해주세요|해봐|하세요)?|다시해(?:줘|주세요|봐)?)$/.test(value)
}

// Only the latest turn in this chat may supply an omitted recipient.
function retrySource(dots){
  const feed=document.querySelector(dots?'#chatFeed':'main')
  const rows=[...feed.querySelectorAll(dots?'.msg':'article')]
  for(const row of rows.reverse()){
    if(row.matches('.mine,.user,[data-peer]'))return
    const tag=row.dataset.relayTag
    if(!tag)continue
    const text=messageText(row.querySelector(dots?'.bubble':'span'))?.trim()||''
    const addressed=dots?/^@(?:muse|뮤즈)(?=$|[\s,:：])/i:/^@(?:dots?|닷츠?|도츠)(?=$|[\s,:：])/i
    // Legacy Dots answers sometimes copied a closed turn's tag into later messages.
    return {tag,stale:addressed.test(text)&&rows.some(r=>r!==row&&r.dataset.relayTag===tag)}
  }
}

function peerReplies(dots,peer){
  const feed=document.querySelector(dots?'#chatFeed':'main')
  const selector=dots?'.msg.dot:not([data-peer])':'article:not(.mine,[data-peer])'
  const key='relay.replies.'+peer
  const saved=new Map()
  try{for(const [id,text] of JSON.parse(sessionStorage.getItem(key)||'[]'))saved.set(id,text)}catch{}
  const legacy=new Map()
  const textOf=row=>row?.dataset.relayAnswer||messageText(row?.querySelector(dots?'.bubble':'span'))?.trim()
  const anchor=row=>row.dataset.relayTag||JSON.stringify([
    document.querySelector('#account')?.value,textOf(row.previousElementSibling),textOf(row)])
  const replies=row=>row.dataset.relayTag?saved:legacy
  function render(){
    const seen=new Set()
    for(const row of [...feed.querySelectorAll(selector)].reverse()){
      if(!replies(row).size)continue
      const id=anchor(row)
      if(seen.has(id))continue
      seen.add(id)
      const answer=replies(row).get(id)
      if(!answer||row.nextElementSibling?.dataset.peer)continue
      const bubble=document.createElement(dots?'div':'article')
      bubble.dataset.peer=peer
      const title=document.createElement(dots?'div':'b')
      title.dataset.assistant=peer.toLowerCase()
      title.textContent=peer
      const body=document.createElement(dots?'div':'span')
      body.textContent=answer
      if(dots){bubble.className='msg dot';title.className='msg-meta';body.className='bubble'}
      bubble.append(title,body)
      row.after(bubble)
      if(!bubble.nextElementSibling)feed.scrollTop=feed.scrollHeight
    }
  }
  new MutationObserver(render).observe(feed,{childList:true})
  render()
  return (direct,goal)=>{
    const rows=[...feed.querySelectorAll(selector)]
    const ref=direct.replyTo
    const exact=ref&&[...rows].reverse().find(r=>typeof ref==='string'?r.dataset.relayTag===ref:
      textOf(r)===ref.answer&&textOf(r.previousElementSibling)===ref.request)
    if(ref&&typeof ref==='object'&&!exact)return false
    const row=exact||rows.at(-1)
    if(!row||direct.name!==peer||!direct.text||(!exact&&row.nextElementSibling))return false
    const addressed=dots?/^@(?:muse|뮤즈)/i:/^@(?:dots?|닷츠?|도츠)/i
    if(!exact&&!addressed.test(textOf(row)))return false
    if(!exact&&(direct.replyTo&&row.dataset.relayTag||!goal||textOf(row.previousElementSibling)!==goal))return false
    const cache=replies(row)
    cache.set(anchor(row),direct.text)
    if(cache.size>30)cache.delete(cache.keys().next().value)
    if(cache===saved)try{sessionStorage.setItem(key,JSON.stringify([...saved]))}catch{}
    render()
    return true
  }
}

function relayBar(input,box,first,peer){
  const bar=document.createElement('div'),label=document.createElement('span'),choose=document.createElement('button')
  bar.className='relay-bar'
  label.role='status'
  choose.type='button'
  choose.textContent=peer+'와 릴레이'
  choose.title='입력한 내용 앞에 @'+peer+' 추가'
  choose.onclick=()=>{
    if(input.disabled||input.readOnly)return
    input.value='@'+peer+' '+input.value
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.focus()
  }
  const only=document.createElement('button')
  only.type='button'
  only.textContent=first+'만'
  only.onclick=()=>{
    if(input.disabled||input.readOnly)return
    input.dispatchEvent(new CustomEvent('relay-local'))
    input.focus()
  }
  bar.append(label,only,choose)
  box.before(bar)
  const key='dialog.recent'
  let mode='',timer,selecting=false
  function paint(){
    clearTimeout(timer)
    const [from,phase,at]=(sessionStorage.getItem(key)||'').split('|')
    const left=Number(at)+12000-Date.now()
    const live=phase==='진행 중'&&left>0
    if(live)timer=setTimeout(paint,left+1)
    const route=from==='Dots'?'Dots ↔ Muse':'Muse ↔ Dots'
    const recent=from?route+' · '+(live||phase!=='진행 중'?phase:'상태 확인 필요'):'릴레이 대기'
    const time=at&&Number.isFinite(+at)?new Date(+at).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}):''
    label.textContent=mode||(input.value.trim()?'일반 채팅 · '+first+'만':live||!time?recent:recent+' · '+time)
    only.hidden=!selecting
    choose.hidden=only.hidden&&(!!mode||live||/^\s*@/.test(input.value))
    bar.dataset.active=String(!!mode||live)
  }
  window.addEventListener('storage',e=>{if(e.key===key)paint()})
  paint()
  return (next,phase,chooseTarget=false)=>{
    selecting=chooseTarget
    mode=next
    if(phase)sessionStorage.setItem(key,[first,phase,Date.now()].join('|'))
    paint()
  }
}

export function link(first,input,target,refresh,identify){
  const dots=first==='Dots'
  const peer=dots?'Muse':'Dots'
  const notify=watchReplies(dots,input)
  try{commonChat(dots,input,peer)}catch{ /* keep native controls available */ }
  const box=document.createElement('div'),status=document.createElement('span'),stop=document.createElement('button')
  box.className='chat-link'
  box.hidden=stop.hidden=true
  status.role='status'
  stop.type='button'
  stop.dataset.relayStop='true'
  stop.textContent='중지'
  box.append(status,' ',stop)
  input.closest(dots?'.compose-row':'form').before(box)
  const indicate=relayBar(input,box,first,peer)
  const showReply=peerReplies(dots,peer)
  const key='dialog.'+first
  const retryKey=key+'.retry'
  function retry(){
    if(!retryRequest(input.value))return
    const row=retrySource(dots)
    if(!row)return
    const saved=JSON.parse(sessionStorage.getItem(retryKey)||'null')
    if(saved?.tag===row.tag)return saved.done?null:saved
    if(row.stale)return {tag:row.tag,account:target()}
  }
  function routeInput(){
    const route=destination(first,input.value)
    if(route!==false||!/^(?:그럼|그거|이거|그대로)?(?:계속|이어서|한번더|더(?=해))(?:진행|검토|보완|고도화|논의|대화|작업|개선|전달)?(?:해|해줘|해봐|해주세요|하자|하세요)?[.!~]*$/.test(input.value.replace(/\s/g,'')))return route
    const last=document.querySelector(dots?'#chatFeed':'main')?.lastElementChild
    const fromPeer=last?.dataset.peer===peer||last?.matches(dots?'.msg.dot':'article:not(.mine)')&&
      (dots?last.previousElementSibling?.querySelector('.msg-meta [data-assistant="muse"]'):
        last.previousElementSibling?.querySelector('b')?.textContent===peer)
    return !!fromPeer&&Number(sessionStorage.getItem(key+'.completed'))===target()
  }
  let activeAccount
  let id=localStorage.getItem(key)||sessionStorage.getItem(key),timer,running=false,version=0,count=0,starting=false
  const update=async (value,original=value.goal)=>{
    const seq=++version
    clearTimeout(timer)
    try{
      const job=await request(value)
      if(seq!==version)return
      running=job.running
      activeAccount=job.account
      const phase=running?'진행 중':job.status?.startsWith('답변 도착')?'답변 도착':job.stopping||job.status?.startsWith('중지')?'중지됨':'확인 필요'
      indicate(running?first+' ↔ '+peer+' · 진행 중':'',phase)
      stop.hidden=!running||!!job.stopping
      box.hidden=false
      status.textContent=job.note?'다음 답변 뒤 추가 지시 전달 예정':job.status||'릴레이 기록이 없습니다. 양쪽 대화에서 수신 여부를 확인하세요.'

      if(value.stop&&/^(?:중지|그만|멈춰|stop)$/i.test(input.value.trim()))input.value=''
      if(running&&job.count!==count){
        count=job.count
        if(dots||job.status.startsWith('Dots'))refresh()
      }
      if(value.start){
        sessionStorage.removeItem(key+'.completed')
        id=job.id
        localStorage.setItem(key,id)
        sessionStorage.setItem(key+'.goal',original)
        sessionStorage.setItem(key+'.route',JSON.stringify({account:value.account,expected:value.expected}))
        count=0
        if(input.value.trim()===original)input.value=''
        if(!running)indicate('')
      }
      if(value.note&&input.value.trim()===value.note){
        sessionStorage.setItem(key+'.goal',value.note)
        input.value=''
      }
      if(running)timer=setTimeout(()=>update({id}),1250)
      else{
        if(localStorage.getItem(key)===id)localStorage.removeItem(key)
        sessionStorage.removeItem(key)
        const goal=sessionStorage.getItem(key+'.goal')
        sessionStorage.removeItem(key+'.goal')
        if(job.status)await refresh()
        if(seq!==version)return
        const route=JSON.parse(sessionStorage.getItem(key+'.route')||'null')
        if(route&&job.status?.startsWith('답변 도착')&&route.account===job.account)
          sessionStorage.setItem(key+'.completed',String(job.account))
        const row=retrySource(dots)
        if(route&&row&&job.count){
          const missing=job.retryTag?row.tag===job.retryTag:job.count===1&&job.status?.includes('수신자 표시가 없어')
          sessionStorage.setItem(retryKey,JSON.stringify({...route,tag:row.tag,done:!missing}))
          if(missing)status.textContent=peer+'에 전달되지 않았습니다. “다시 보내줘”로 새 릴레이를 시작하세요.'
        }
        sessionStorage.removeItem(key+'.route')
        if(!job.count&&/Muse (로그인|실시간 연결)/.test(job.status)){
          if(!input.value&&goal){input.value=goal;input.dispatchEvent(new Event('input'))}
          box.hidden=false
          status.textContent=/Muse 로그인/.test(job.status)?'Muse 로그인이 필요합니다. 설정 → Muse → 로그인 후 다시 보내세요.':'Muse 연결을 확인한 뒤 다시 보내세요. 전송하지 않았습니다.'
        }
        if(job.direct&&seq===version&&(!activeAccount||activeAccount===target())){
          box.hidden=showReply(job.direct,goal)
          if(box.hidden)notify()
          if(!box.hidden)status.textContent=peer+' 답변의 원래 대화를 확인하세요.'
        }
      }
    }catch(e){
      box.hidden=false
      status.textContent=e.message
      indicate(running?'릴레이 상태 재확인 중':'','확인 필요')
      if(running)timer=setTimeout(()=>update({id}),3000)
    }
  }
  stop.onclick=()=>update({id,stop:true})
  let localDraft
  input.addEventListener('relay-local',()=>{
    localDraft=input.value
    box.hidden=true
    indicate('')
  })
  function chooseDestination(){
    box.hidden=false
    status.textContent='대상을 선택한 뒤 전송하세요. 아직 보내지 않았습니다.'
    indicate('전송 대상 선택',null,true)
  }
  input.addEventListener('input',()=>{
    localDraft=undefined
    if(running)return
    if(toPickle(input.value)){
      box.hidden=false
      indicate(first+' → 피클 · 전송 전')
      status.textContent='피클 작업함에 새 작업 등록 · 다음 확인 때 처리'
      return
    }
    const resume=retry()
    const route=routeInput()
    if(!resume&&route===null)return chooseDestination()
    box.hidden=!resume&&!route
    indicate(box.hidden?'':first+' → '+peer+' · 전송 전')
    status.textContent=(resume?'새 릴레이로 ':'Hub에서 ')+peer+(dots?' '+target():'')+'에 연결 · 양쪽 기록 및 사용량 적용'
  })
  if(id)update({id})
  window.addEventListener('storage',e=>{
    if(e.key===key&&e.newValue&&e.newValue!==id&&!starting){
      id=e.newValue
      update({id})
    }
  })
  return async (blocked,nativePending=false)=>{
    if(starting)return true
    if(await appCommand(input))return true
    if(toPickle(input.value)){
      box.hidden=false
      if(running||blocked||!hubWindow().pickleChat){
        status.textContent='진행 중인 대화와 첨부를 확인하거나 피클 탭을 이용하세요.'
        return true
      }
      const text=input.value.trim().replace(/^@(?:피클|pickle)\s*/i,'')
      if(!text||/@dots\b/i.test(text)){status.textContent='피클에게 맡길 내용만 입력하세요.';return true}
      starting=true
      input.readOnly=true
      indicate(first+' → 피클 · 등록 중')
      status.textContent='피클 작업함에 등록 중…'
      try{
        const item=await hubWindow().pickleChat.send(input,document.createElement('button'),'',true)
        if(!item)throw Error()
        const open=document.createElement('button')
        open.type='button'
        open.textContent=item.id+' 보기'
        open.onclick=()=>{
          if(parent.showPickleTask)return parent.showPickleTask(item.id)
          if(parent.openRelayFloat)return parent.openRelayFloat('pickle',item.id)
          hubWindow().pickleChat.open(item.id)
        }
        status.replaceChildren('피클 확인 대기 · ',open)
        input.style.height=''
      }catch{status.textContent='등록 확인 실패 · 재전송 전에 피클 작업함을 확인하세요.'}
      finally{starting=false;input.readOnly=false;indicate('')}
      return true
    }
    if(running){
      if(blocked){status.textContent='첨부 없이 같은 대화에서 지시하세요.';return true}
      if(activeAccount&&target()!==activeAccount){
        status.textContent='진행 중인 Muse 계정 '+activeAccount+'에서 추가 지시를 보내세요.'
        return true
      }
      const note=input.value.trim()
      await update(/^(?:중지|그만|멈춰|stop)$/i.test(note)?{id,stop:true}:{id,note})
      return true
    }
    const resume=retry()
    const route=localDraft===input.value?false:routeInput()
    if(!resume&&route===null){chooseDestination();return true}
    if(!resume&&!route){
      if(!dots&&!nativePending)pendingMuse(input,input.value,true)
      return false
    }
    if(input.value.trim().toLowerCase()==='@'+peer.toLowerCase()){
      box.hidden=false
      status.textContent=peer+'에게 보낼 내용을 입력하세요.'
      return true
    }
    if(resume&&resume.account!==target()){
      box.hidden=false
      status.textContent='Muse 계정이 변경되어 전달을 멈췄습니다. 수신자를 다시 지정하세요.'
      return true
    }
    if(blocked||!target()){
      box.hidden=false
      status.textContent='첨부 없이 기본 Dots와 Muse에서 대화하세요.'
      return true
    }
    starting=true
    indicate(first+' → '+peer+' · 연결 확인 중')
    const goal=input.value.trim(),account=target()
    const pending=!dots&&pendingMuse(input,goal,false)
    try{
      const expected=await identify?.()
      if(goal!==input.value.trim()||account!==target()||dots&&!expected)throw Error()
      if(resume&&(retry()?.tag!==resume.tag||resume.expected&&resume.expected!==expected))throw Error()
      const next=resume?'@'+peer+' 직전 요청을 이어서 상대에게 보낼 본문을 바로 작성하세요.\n'+goal:goal
      await update({start:true,first,account,expected,goal:next},goal)
    }catch{indicate('','확인 필요');box.hidden=false;status.textContent='대화 대상을 다시 확인하세요.'}
    finally{
      starting=false
      if(pending){
        if(!running)pending.remove()
        else pending.querySelector('b').textContent='나'
      }
    }
    return true
  }
}

// Also supports Muse versions that only signal login through the header.
function museLoginPrompt(input,log){
  const login=document.querySelector('#login'),state=document.querySelector('#state')
  const account=document.querySelector('#account')
  const notice=document.createElement('div')
  notice.className='muse-login'
  notice.setAttribute('role','status')
  const title=document.createElement('b'),message=document.createElement('p'),button=document.createElement('button')
  title.dataset.assistant='muse'
  button.type='button'
  button.textContent='Muse 로그인'
  button.onclick=()=>login.click()
  notice.append(title,message,button)
  function render(){
    const text=state.textContent
    const waiting=text.includes('인증 후 로그인')||text.startsWith('Muse 창을 열고')
    const required=text==='로그인 필요'
    if(text.includes('Chrome에서 로그인과 대화 상태를 확인하세요.'))
      state.textContent='Muse 연결을 확인하지 못했습니다. 먼저 대화를 다시 불러오고, 전송 내역을 확인하세요.'
    if(!waiting&&!required){notice.remove();return}
    log.querySelector('#empty')?.remove()
    title.textContent='Muse · 계정 '+account.value
    message.textContent=waiting?'Hub PC에서 Muse 전용 Chrome을 여는 중입니다. 이미 열려 있다면 해당 창을 확인하세요. 최대 5분 기다립니다.':
      'Muse에 로그인해 주세요. 아래 버튼을 누르면 Hub PC에서 Chrome 로그인 창이 열립니다.'
    button.hidden=waiting
    button.disabled=login.disabled
    if(!notice.isConnected)log.append(notice)
    log.scrollTop=log.scrollHeight
  }
  const observer=new MutationObserver(render)
  observer.observe(state,{childList:true})
  observer.observe(login,{attributes:true,attributeFilter:['disabled','hidden']})
  render()
}

function watchReplies(dots,input){
  const name=dots?'dot':'muse'
  let visible=false
  const update=arrived=>{
    const reading=visible&&!document.hidden&&hubWindow().document.hasFocus()
    if(reading||arrived)hubWindow().assistantUnread?.(name,!reading)
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    update(false)
  }).observe(input)
  window.addEventListener('focus',()=>update(false))
  document.addEventListener('visibilitychange',()=>update(false))
  const notify=()=>update(true)
  if(dots)window.onDotReply=notify
  else{
    // Muse locks the composer while sending. Only the final answer survives unlock.
    const log=document.querySelector('main')
    let question
    new MutationObserver(()=>{
      if(input.disabled){
        question=log.lastElementChild?.matches('article.mine')?log.lastElementChild:null
      }else{
        if(question?.isConnected&&question.nextElementSibling?.matches('article:not(.mine,[data-peer])'))notify()
        question=null
      }
    }).observe(input,{attributeFilter:['disabled']})
  }
  return notify
}

function commonChat(dots,input,peer){
  const $=q=>document.querySelector(q)
  const root=document.documentElement
  const host=hubWindow().document.documentElement
  const theme=()=>{
    const styles=getComputedStyle(host)
    for(const prop of ['bg','panel','panel2','text','muted','line','line-strong','accent','accent-soft','accent-fill','on-accent']){
      const value=styles.getPropertyValue('--'+prop)
      if(value)root.style.setProperty('--'+prop,value)
    }
    root.style.colorScheme=styles.colorScheme
  }
  if(!dots){
    // Older running Muse servers cache ui.js until the next launch.
    const log=$('main')
    museLoginPrompt(input,log)
    hubWindow().bindAssistantLinks?.(log,'article>span')
    const clean=()=>{
      for(const row of log.querySelectorAll('article:not([data-pending],[data-peer])')){
        const title=row.querySelector('b')
        if(!title)continue
        if(!row.classList.contains('mine')){
          title.dataset.assistant='muse'
          continue
        }
        const value=row.querySelector('span')
        const match=value?.textContent.match(/^[\s\u200b]*(?:(?:나|You|User message)\s*[:：]\s*)?(?:\[AI Relay [a-f0-9]{12}\]|공동 작업 요청 · )[\s\S]*?\s(나|Dots)\s*→\s*Muse\s+([\s\S]*)$/)
        if(match){
          title.textContent=match[1]
          value.textContent=match[2]
        }
        if(title.textContent==='Dots')title.dataset.assistant='dots'
      }
    }
    clean()
    new MutationObserver(clean).observe(log,{childList:true})
  }
  const toolbar=dots?$('.topbar'):$('header')
  const refresh=$(dots?'#btnRefresh':'#history')
  const tools=document.createElement('button')
  const extras=dots?document.createElement('div'):$('.tools')
  const button=(label,action)=>{
    const b=document.createElement('button')
    b.type='button'
    b.textContent=label
    b.onclick=action
    return b
  }
  if(dots){
    extras.className='chat-extra'
    extras.append($('#btnToggleInsights'),$('#btnToggleSettings'))
    toolbar.after(extras)
    toolbar.replaceChildren($('#selAccount'),$('#btnLogin'))
    $('#btnSend').textContent='전송'
    $('#btnPickFile').title='파일 첨부'
  }else{
    toolbar.querySelector('strong').hidden=true
    const details=$('body>details')
    extras.after(details)
    const file=$('form input'),form=$('form'),send=$('#send')
    const name=$('#museFiles')||document.createElement('span')
    const attach=button('',()=>file.click())
    attach.className='icon-btn'
    attach.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.19 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>'
    const session=button('@',()=>{
      const open=details.hidden||!details.open
      expand(open)
      details.open=open
      if(open)$('#sessions').focus()
    })
    session.className='icon-btn'
    session.title='Hub 세션 연결'
    session.setAttribute('aria-label',session.title)
    attach.setAttribute('aria-label','파일 첨부 · 최대 10개, 합계 20MB')
    attach.title='파일 첨부 · 최대 10개, 합계 20MB'
    file.hidden=true
    form.replaceChildren(name,attach,session,file,input,send)
    input.rows=1
    input.addEventListener('input',()=>{input.style.height='auto';input.style.height=input.scrollHeight+2+'px'})
  }
  refresh.textContent='새로고침'
  tools.type='button'
  tools.textContent='도구'
  extras.id='chatExtras'
  tools.setAttribute('aria-controls',extras.id)
  function expand(open){
    tools.setAttribute('aria-expanded',String(open))
    extras.hidden=!open
    if(!dots)$('body>details').hidden=!open
    else if(!open){
      if(!$('#settingsPanel').hidden)$('#btnToggleSettings').click()
      if(!$('#insightsPanel').hidden)$('#btnToggleInsights').click()
    }
  }
  tools.onclick=()=>expand(extras.hidden)
  expand(dots&&(!$('#settingsPanel').hidden||!$('#insightsPanel').hidden))
  toolbar.append(refresh,tools)
  const trigger=dots?$('#btnMentionSession'):$('form button[aria-label="Hub 세션 연결"]')
  mentions(input,trigger,hubWindow().pickleChat?[peer,'피클']:[peer],trigger.onclick)
  inputHistory(input,()=>dots
    ? [...document.querySelectorAll('#chatFeed .msg.user')].filter(r=>r.querySelector('.msg-meta span')?.textContent.startsWith('나 ·')).map(r=>messageText(r.querySelector('.bubble')))
    : [...document.querySelectorAll('main article.mine')].filter(r=>r.querySelector('b')?.textContent==='나').map(r=>messageText(r.querySelector('span'))))
  input.placeholder='@'+peer+(hubWindow().pickleChat?' · @피클':'')+' 또는 메시지'
  const css=document.createElement('link')
  css.rel='stylesheet'
  css.href=new URL('./style.css',import.meta.url)
  root.classList.add('relay-chat')
  theme()
  const observer=new MutationObserver(theme)
  observer.observe(host,{attributes:true,attributeFilter:['data-theme','style','class']})
  window.addEventListener('pagehide',()=>observer.disconnect(),{once:true})
  document.head.append(css)
}

export async function appCommand(input){
  const text=input.value.trim()
  const explicit=/^@(?:app|앱)(?=\s|$)/i.test(text)
  if(!explicit&&(!/^[^@\n]{1,80}\s(?:열어\s*줘|보여\s*줘|실행해\s*줘|결과|열기|실행)[.!?]?$/u.test(text)||!hubWindow().api))return false
  if(input.dataset.appBusy)return true
  input.dataset.appBusy='1'
  try{
    const {showApps}=await import('./hub-apps.js')
    return await showApps(input,text,explicit)
  }catch{
    const msg=document.createElement('small')
    msg.role='alert'
    msg.textContent='허브 앱에 연결할 수 없습니다. 허브에서 AI Relay를 다시 열어 주세요.'
    input.closest('.composer,form,.pk-compose').before(msg)
    setTimeout(()=>msg.remove(),5000)
    return true
  }finally{delete input.dataset.appBusy}
}

export function mentions(input,trigger,names,sessions){
  input.previewAttachment=(chip,f)=>{
    const tag=/\.(mp4|webm|m4v|mov|ogv)$/i.test(f.name)?'video':/\.(png|jpe?g|webp|bmp|avif|gif)$/i.test(f.name)?'img':''
    if(!tag)return
    const thumb=document.createElement(tag)
    thumb.className='relay-thumb'
    thumb.setAttribute('aria-hidden','true')
    if(tag==='video'){thumb.muted=true;thumb.playsInline=true;thumb.preload='metadata'}
    const local=typeof f.url!=='string'
    const url=local?URL.createObjectURL(f):f.url
    thumb.onerror=()=>thumb.remove()
    if(local){
      const release=()=>URL.revokeObjectURL(url)
      thumb.addEventListener(tag==='video'?'loadeddata':'load',release,{once:true})
      thumb.addEventListener('error',release,{once:true})
      setTimeout(release,30000)
    }
    thumb.src=url
    chip.prepend(thumb)
  }
  const menu=document.createElement('div')
  menu.className='assistant-mentions'
  menu.id='assistantMentions'
  menu.setAttribute('role','group')
  menu.setAttribute('aria-label','비서 호출')
  trigger.title='비서 호출'+(sessions?' · 세션 참조':'')
  trigger.setAttribute('aria-label',trigger.title)
  trigger.setAttribute('aria-controls',menu.id)
  const row=input.parentElement
  row.classList.add('mention-anchor')
  row.append(menu)
  let index=0
  function close(){
    menu.hidden=true
    trigger.setAttribute('aria-expanded','false')
  }
  close()
  function highlight(i){
    index=(i+menu.children.length)%menu.children.length
    Array.from(menu.children).forEach((b,j)=>b.classList.toggle('chosen',j===index))
  }
  function show(){
    if(input.readOnly||input.disabled)return
    const other=document.getElementById('mentionPop')
    if(other)other.hidden=true
    menu.replaceChildren()
    for(const name of [...names,...(hubWindow().api?['app']:[]),...(sessions?['']:[])]){
      const button=document.createElement('button')
      button.type='button'
      button.textContent=name?'@'+name:'Hub 세션 참조'
      button.onclick=e=>{
        e.stopPropagation()
        close()
        const draft=input.value.replace(/@$/,'')
        if(name==='app'){
          input.value=draft
          input.focus()
          import('./hub-apps.js').then(m=>m.showApps(input,'@app',true)).catch(()=>{input.value='@app '+draft})
          return
        }
        input.value=name?'@'+name+' '+draft.replace(/^\s*@(?:dots?|muse|피클|pickle|뮤즈|닷츠?)\s+/i,'').trimStart():draft
        input.dispatchEvent(new Event('input',{bubbles:true}))
        input.focus()
        if(!name)sessions.call(trigger)
      }
      menu.append(button)
    }
    menu.hidden=false
    trigger.setAttribute('aria-expanded','true')
    highlight(0)
  }
  trigger.onclick=()=>{if(menu.hidden){input.focus();show()}else close()}
  input.addEventListener('input',()=>/(?:^|\s)@$/.test(input.value)?show():close())
  const key=e=>{
    if(menu.hidden||e.isComposing)return
    if(!['ArrowDown','ArrowUp','Escape','Enter'].includes(e.key)||e.shiftKey)return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(e.key==='Escape'){close();input.focus()}
    else if(e.key==='Enter')(menu.contains(e.target)?e.target:menu.children[index]).click()
    else {highlight(index+(e.key==='ArrowDown'?1:-1));menu.children[index].focus()}
  }
  input.addEventListener('keydown',key,true)
  menu.addEventListener('keydown',key,true)
  for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
    if(e.target!==input&&!trigger.contains(e.target)&&!menu.contains(e.target))close()
  })
}
