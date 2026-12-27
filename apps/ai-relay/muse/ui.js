import {connect} from './sessions.js'
const $=s=>document.querySelector(s)
const state=$('#state'),log=$('main'),input=$('form textarea'),file=$('input')
const account=$('#account'),threads=$('#threads')
new MutationObserver(records=>{
  for(const r of records)for(const el of r.removedNodes)
    if(!el.isConnected)el.querySelectorAll?.('a[download][href^="blob:"]').forEach(a=>URL.revokeObjectURL(a.href))
}).observe(log,{childList:true})
let ready=false,busy=false,dialogLink,toPickle,retry,attempt=0
const auth=new BroadcastChannel('muse-login')
const key=location.pathname.match(/^(?:\/h\/[a-z0-9-]+)?\/app-ai-relay\/(relay-session|[a-zA-Z0-9]+)\/muse\//i)?.[1]
if(key){
  account.value=sessionStorage.getItem('relay.muse')||'1'
  account.addEventListener('change',()=>sessionStorage.setItem('relay.muse',account.value))
  import('../team.js').then(({link,toPickle:isPickle})=>{
    toPickle=isPickle
    input.placeholder='Muse에 질문하기 · @Dots'
    dialogLink=link('Muse',input,()=>Number(account.value),()=>run('history'))
  }).catch(()=>{})
}
const offline=$('#offline')
$('#reconnect').onclick=()=>run('reconnect')
// Only read the local socket state. Never poll Muse or resend a draft.
function updateSend(){
  $('#send').disabled=busy||!ready||(!offline.hidden&&!toPickle?.(input.value))
}
input.addEventListener('input',updateSend)
let checking=false
setInterval(async()=>{
  if(checking||busy||!ready||document.hidden||!log.getClientRects().length)return
  const id=account.value
  checking=true
  try{
    const response=await fetch('./connection',{method:'POST',headers:{
      'Content-Type':'application/json','X-Muse-Dots':'1','X-Muse-Account':id}})
    const result=await response.json()
    if(busy||!ready||id!==account.value||typeof result.connected!=='boolean'||offline.hidden===result.connected)return
    offline.hidden=result.connected
    $('#offline span').textContent=result.notice||''
    updateSend()
    if(result.connected)state.textContent='Muse 실시간 연결 복구 · 작성한 메시지는 직접 전송하세요.'
  }catch{}finally{checking=false}
},5000)
function lock(value){
  busy=value
  for(const el of document.querySelectorAll('button:not([data-relay-stop]),select,input,textarea'))
    el.disabled=value||(!ready&&el.hasAttribute('data-auth'))
  updateSend()
}
function append(role,text){
  $('#empty')?.remove()
  const item=document.createElement('article')
  if(role==='user') item.className='mine'
  const title=document.createElement('b')
  const tag=role==='assistant'&&text.match(/^\s*\[AI Relay ([a-f0-9]{12})\]/)
  if(tag)item.dataset.relayTag=tag[1]
  const relay=role==='user'&&text.match(/^[\s\u200b]*(?:(?:나|You|User message)\s*[:：]\s*)?(?:\[AI Relay [a-f0-9]{12}\]|공동 작업 요청 · )[\s\S]*?\s(나|Dots)\s*→\s*Muse\s+([\s\S]*)$/)
  if(relay)text=relay[2]
  if(role==='assistant'&&/^\[AI Relay [a-f0-9]{12}\]/.test(text))
    text=text.replace(/^\[AI Relay [a-f0-9]{12}\]\s*/,'').replace(/\s*\[\/끝\]$/,'').replace(/^@나[,:]?\s*/,'')
  title.textContent=role==='user'?relay?.[1]||'나':'Muse'
  const content=document.createElement('span')
  content.textContent=text
  item.append(title,content)
  log.append(item)
  log.scrollTop=log.scrollHeight
  return content
}
function reset(){
  clearTimeout(retry)
  attempt=0
  offline.hidden=true
  ready=false
  $('#login').hidden=false
  log.innerHTML='<div id="empty"><h2>무엇을 도와드릴까요?</h2>저장된 로그인으로 현재 대화를 불러옵니다.</div>'
  threads.length=1
}
const previews=new Map()
function displayFiles(item,uploads){
    for(const f of uploads){
      const a=document.createElement('a')
      a.href=URL.createObjectURL(f)
      a.download=f.name
      a.textContent='↓ '+f.name
      const tag=/\.(webm|mov|mp4|m4v|ogv)$/i.test(f.name)?'video':/\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(f.name)?'img':''
      if(tag){
        const view=document.createElement(tag)
        view.src=a.href
        view.setAttribute('aria-label',f.name)
        if(tag==='video'){view.controls=true;view.playsInline=true;view.preload='metadata'}
        view.onerror=()=>view.hidden=true
        item.append(view)
      }
      item.append(a)
    }
}
async function run(action,data={},uploads=[]){
  if(busy)return
  if(action==='restore'||action==='login'){
    clearTimeout(retry)
    $('#retryRestore')?.remove()
  }
  if(action==='chat'&&dialogLink&&await dialogLink(!!data.files?.length,true)){updateSend();return}
  let question
  if(action==='chat'){
    question=append('user',data.text+(data.files||[]).map(f=>'\n📎 '+f.name).join('')).parentElement
    displayFiles(question,uploads)
    log.scrollTop=log.scrollHeight
    question.querySelector('b').textContent='나 · 전송 중'
    input.value=''
    input.style.height=''
  }
  const started=performance.now()
  lock(true)
  state.textContent=action==='login'?'Muse 창을 열고 있습니다. Chrome에서 로그인해 주세요. 최대 5분 기다립니다.':action==='chat'?'Muse 응답 대기 중':'불러오는 중'
  try{
    const response=await fetch('./'+action,{method:'POST',
      headers:{'Content-Type':'application/json','X-Muse-Dots':'1',Accept:action==='chat'?'application/x-ndjson':'application/json'},
      body:JSON.stringify({...data,account:Number(account.value)})})
    const r=await receive(response,started,question)
    if(action==='restore'&&response.status===409){
      state.textContent='다른 Muse 요청이 끝나면 대화를 다시 불러옵니다.'
      $('#login').hidden=true
      retry=setTimeout(()=>{
        if(document.hidden||!log.getClientRects().length)return
        if(busy){retry=setTimeout(recover,1000);return}
        run('restore')
      },Math.min(10000,500*2**attempt++))
      return
    }
    attempt=0
    if(r.timedOut&&question){
      question.querySelector('b').textContent='나 · 답변 확인 필요'
      state.textContent=r.error
      file.value=''
      file.dispatchEvent(new Event('reset-files'))
      return
    }
    if(r.error||!response.ok) throw Error(r.error||'연결을 확인하세요.')
    if('ready' in r){
      ready=r.ready
      if(ready&&action==='login')auth.postMessage(account.value)
      $('#login').hidden=ready
      offline.hidden=!ready||r.connected!==false
      $('#offline span').textContent=r.notice||''
      if((!ready||!offline.hidden)&&question){
        question.remove()
        input.value=data.text
        input.dispatchEvent(new Event('input'))
      }
      if(!ready&&!key){
        $('#empty')?.remove()
        $('#loginPrompt')?.remove()
        const prompt=document.createElement('section')
        prompt.id='loginPrompt'
        prompt.setAttribute('role','status')
        const button=document.createElement('button')
        button.textContent='Muse 로그인'
        button.onclick=()=>$('#login').click()
        prompt.append('계정 '+account.value+' · Hub PC의 Chrome에서 로그인해 주세요.',button)
        log.append(prompt)
        log.scrollTop=log.scrollHeight
      }
    }
    state.textContent=!ready?'로그인 필요':offline.hidden?'연결됨 · 현재 대화':question?'메시지를 보내지 않았습니다.':'실시간 연결 재시도 중'
    if(r.chats){
      threads.length=1
      for(const c of r.chats) threads.add(new Option(c.title,c.index,false,c.active))
      state.textContent='대화 '+r.chats.length+'개'
    }
    if(r.messages){
      if(action==='new'){reset();ready=true;$('#login').hidden=true}
      else log.replaceChildren()
      const used=new Set()
      for(const m of r.messages){
        const item=append(m.role,m.text).parentElement
        const id=account.value+':'+m.attachmentKey
        if(m.attachmentKey&&!used.has(id)&&previews.has(id)){
          displayFiles(item,previews.get(id))
          used.add(id)
        }
      }
      log.scrollTop=log.scrollHeight
      state.textContent=r.truncated?'최근 대화 일부만 표시합니다.':'대화 '+r.messages.length+'건'
    }
    if(r.reply){
      if(r.attachmentKey&&uploads.length){
        previews.set(account.value+':'+r.attachmentKey,uploads)
        if(previews.size>10)previews.delete(previews.keys().next().value)
      }
      if(question)question.querySelector('b').textContent='나'
      append('assistant',r.reply)
      const t=r.timings
      if(t){
        const sec=ms=>(ms/1000).toFixed(1)+'초'
        state.textContent='전송 준비 '+sec(r.prepared??t.dispatched)+(r.first?' · 첫 표시 '+sec(r.first):'')+' · 전체 '+sec(performance.now()-started)
      }
      input.value=file.value=''
      file.dispatchEvent(new Event('reset-files'))
    }
    return r
  }catch(e){
    if(question){question.remove();input.value=data.text;input.dispatchEvent(new Event('input'))}
    state.textContent=e.message
    $('#login').hidden=false
    if(action==='restore'){
      const retryButton=document.createElement('button')
      retryButton.id='retryRestore'
      retryButton.textContent='대화 다시 불러오기'
      retryButton.onclick=()=>run('restore')
      log.append(retryButton)
    }
  }
  finally{lock(false)}
}
connect($,run,reset,lock)
function recover(){
  if(!busy&&(!ready||!log.childElementCount)&&!document.hidden)run('restore')
}
auth.onmessage=e=>{if(e.data===account.value)recover()}
document.addEventListener('visibilitychange',recover)
let wasHidden=false
new IntersectionObserver(([entry])=>{
  if(entry.isIntersecting&&wasHidden)recover()
  wasHidden=!entry.isIntersecting
}).observe(log)
reset()
run('restore')
async function receive(response,started,question){
  if(!response.headers.get('content-type')?.includes('ndjson'))return response.json()
  let partial='',answer,prepared,first
  try{
    for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
      const lines=(partial+chunk).split('\n')
      partial=lines.pop()
      for(const line of lines){
        const {sending,accepted,preview,result}=JSON.parse(line)
        if(result)return {...result,prepared,first}
        if(sending){
          prepared=performance.now()-started
          state.textContent='Muse 대화에 메시지가 표시되는지 확인 중'
        }
        if(accepted||preview){
          if(question)question.querySelector('b').textContent='나'
          state.textContent='Muse 대화에 표시됨 · 답변 대기 중'
        }
        if(preview){
          first??=performance.now()-started
          state.textContent='Muse 작성 중'
          answer??=append('assistant','')
          const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<60
          answer.textContent=preview
          if(bottom)log.scrollTop=log.scrollHeight
        }
      }
    }
  }finally{answer?.parentElement.remove()}
  throw Error('응답이 끊겼습니다. 재전송 전에 대화를 확인하세요.')
}
