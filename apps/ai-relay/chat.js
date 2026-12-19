const $=q=>document.querySelector(q)
let password=''
const state=$('[role=status]'),log=$('#log'),tabs=$('[role=tablist]')
const drafts=new Map()
const input=$('textarea')
let recalled,draft
input.addEventListener('input',()=>{recalled=null})
input.addEventListener('keydown',e=>{
  if(!['ArrowUp','ArrowDown'].includes(e.key)||e.isComposing||e.keyCode===229||
    e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||input.selectionStart!==input.selectionEnd)return
  const up=e.key==='ArrowUp'
  if(!recalled?.isConnected){
    if(!up||input.value.slice(0,input.selectionStart).includes('\n'))return
    recalled=null
    draft=input.value
  }
  const rows=[...log.querySelectorAll('article.mine')]
  if(!rows.length)return
  const i=recalled?rows.indexOf(recalled):rows.length
  e.preventDefault()
  recalled=rows[Math.max(0,i+(up?-1:1))]
  input.value=recalled?recalled.lastChild.textContent:draft
  input.setSelectionRange(input.value.length,input.value.length)
})
let name=''
function choose(button){
  if(name===button.value)return
  recalled=null
  drafts.set(name,{text:$('textarea').value,items:[...log.children]})
  name=button.value
  for(const tab of tabs.children)tab.setAttribute('aria-selected',String(tab===button))
  log.replaceChildren(...(drafts.get(name)?.items||[]))
  $('textarea').value=drafts.get(name)?.text||''
  state.textContent=''
}
function append(user,text){
  const relay=user&&text.match(/^[\s\u200b]*(?:(?:나|You|User message)\s*[:：]\s*)?\[AI Relay [a-f0-9]{12}\][\s\S]*?\s(나|Dots|Muse)\s*→\s*(?:Muse|Dots)\s+([\s\S]*)$/)
  if(relay)text=relay[2]
  if(!user&&/^\s*\[AI Relay [a-f0-9]{12}\]/.test(text))
    text=text.replace(/^\s*\[AI Relay [a-f0-9]{12}\]\s*/,'').replace(/\s*\[\/끝\]$/,'').replace(/^@나[,:]?\s*/,'')
  const entry=document.createElement('article')
  const title=document.createElement('b')
  title.textContent=user?relay?.[1]||'나':name==='dots'?'Dot':'Muse'
  if(user)entry.className=title.textContent==='나'?'mine':'relayed'
  if(!user)title.dataset.assistant=name
  else if(relay&&relay[1]!=='나')title.dataset.assistant=relay[1].toLowerCase()
  entry.append(title,document.createElement('br'),text)
  log.append(entry)
  log.scrollTop=log.scrollHeight
  return entry
}
async function run(action){
  const text=$('textarea').value
  const pending=action==='send'&&append(true,text)
  if(pending){recalled=null;input.value=''}
  state.textContent='처리 중…'
  const controls=document.querySelectorAll('form button,textarea,select,input')
  controls.forEach(el=>el.disabled=true)
  try{
    const r=await fetch('./api',{method:'POST',headers:{'x-ai-relay':'1','content-type':'application/json'},
      body:JSON.stringify({action,password,name,text:action==='send'?text:undefined})})
    const data=await r.json()
    if(!r.ok)throw Error(data.error||'접속 실패')
    if(data.names){
      for(const n of ['dots','muse'].filter(n=>data.names.includes(n))){
        const tab=document.createElement('button')
        tab.type='button'
        tab.setAttribute('role','tab')
        tab.value=n
        tab.textContent=n==='dots'?'Dot':'Muse'
        tab.onclick=()=>choose(tab)
        tab.onkeydown=e=>{
          if(!['ArrowLeft','ArrowRight'].includes(e.key))return
          const next=tab.nextElementSibling||tab.previousElementSibling
          next?.focus()
          next?.click()
        }
        tabs.append(tab)
      }
      choose(tabs.firstElementChild)
      $('#login').hidden=true
      $('#chat').hidden=$('#lock').hidden=false
    }
    if(data.messages){
      log.replaceChildren()
      for(const m of data.messages)append(m.user,m.text)
    }
    if(data.reply){
      append(false,data.reply)
      $('textarea').value=''
    }
    state.textContent=data.names?'연결됨 · 새로고침으로 현재 대화를 확인하세요.':'완료'
  }catch(e){
    if(pending){pending.remove();$('textarea').value=text}
    state.textContent=e.message
  }
  finally{controls.forEach(el=>el.disabled=false)}
}
$('#login').onsubmit=e=>{
  e.preventDefault()
  password=$('input').value
  $('input').value=''
  run('connect')
}
$('#chat').onsubmit=e=>{e.preventDefault();run('send')}
$('#refresh').onclick=()=>run('history')
$('#lock').onclick=()=>location.reload()
