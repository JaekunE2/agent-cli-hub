import {names} from './integrated-form.js'
const birdPrompt=`버드야, 내가 전달한 AI Relay 전용 주소를 일반 웹페이지로 지금 한 번만 새로 열어 줘. 주소를 반복 일정에 저장하지 마. 주소와 인증 정보는 답변에 노출하지 마.
대기 요청이 없으면 없다고 알려 줘. 요청이 있으면 내용을 읽고 답변 칸에 한국어로 6,000자 이내로 작성해 줘. 이전 의견은 참고만 하고 결제, 계정 변경, 파일 수정 등 다른 작업은 하지 마.
반드시 내 승인을 받은 뒤에만 ‘승인받은 답변 전송’을 한 번 눌러 줘. 요청 등록 후 24시간 안에 전송해야 해. 전송 완료가 확인되지 않으면 재전송하지 말고 알려 줘.`

async function writeBird(value,settings,active){
  // Start the clipboard operation while the click still has user activation.
  try{
    if(navigator.clipboard?.write&&window.ClipboardItem){
      const blob=value.then(text=>new Blob([text],{type:'text/plain'}))
      blob.catch(()=>{})
      await navigator.clipboard.write([new ClipboardItem({'text/plain':blob})])
      return true
    }
  }catch{}
  const text=await value
  if(!active())return false
  try{
    await navigator.clipboard.writeText(text)
    return true
  }catch{}
  if(!active())return false
  const field=document.createElement('textarea')
  field.className='address-copy'
  field.readOnly=true
  field.setAttribute('aria-label','직접 복사할 내용')
  field.value=text
  settings.append(field)
  field.focus()
  field.select()
  field.setSelectionRange(0,text.length)
  try{
    if(document.execCommand('copy')){
      field.remove()
      return true
    }
  }catch{}
  return false
}

export function mount(panel,key,name){
  panel.innerHTML='<header><strong></strong><button>연결</button></header><small role="status"></small><section role="log"></section><form><textarea required maxlength="6000" rows="2" aria-label="메시지" placeholder="메시지 입력"></textarea><button disabled>전송</button></form>'
  const [connect,send]=panel.querySelectorAll('button')
  const status=panel.querySelector('small'),log=panel.querySelector('section')
  const input=panel.querySelector('textarea')
  panel.querySelector('strong').textContent=names[name]
  const mcp=name!=='duet',bird=name==='bird'
  const help=!mcp?'연결을 누르고 전용 Chrome에서 Duet에 로그인한 뒤 다시 연결하세요.':
    name==='bird'?'연동 복사를 눌러 버드 대화에만 붙여 넣으세요.':
    'Grok Bot에 MCP 주소를 등록하고 요청 조회를 설정한 뒤 연결을 확인하세요.'
  const settings=document.createElement(bird?'div':'details')
  if(mcp)status.after(settings)
  if(mcp&&!bird){
    settings.innerHTML='<summary>MCP 연결 설정</summary><small>전용 주소를 신뢰하는 비서에만 등록하세요. 주소를 가진 사람은 이 작업함의 요청을 읽고 답할 수 있습니다. 비서에서 next_request를 주기적으로 호출하고 요청이 있으면 reply_request에 id와 답변 text를 보내도록 설정하세요. 대기 시간은 5분입니다.</small><footer><button>주소 발급·복사</button><button>주소 폐기</button></footer>'
    const [link,revoke]=settings.querySelectorAll('button')
    link.onclick=()=>refresh('link')
    revoke.onclick=()=>{if(confirm('이 비서의 주소를 폐기하고 대기 중인 요청을 취소할까요?'))refresh('unlink')}
    settings.ontoggle=()=>{if(!settings.open)clearCopy()}
  }
  if(bird){
      const copy=document.createElement('button')
      copy.textContent='연동 복사'
      copy.title='예약 안내와 비공개 주소를 복사합니다. 버드 대화에만 붙여 넣으세요.'
      connect.after(copy)
      settings.hidden=true
      settings.innerHTML='<output aria-live="polite"></output><button hidden>닫기</button>'
      const close=settings.querySelector('button')
      close.onclick=()=>{clearCopy();copy.focus()}
      const note=settings.querySelector('output')
      const schedule='1. 공개 알림 예약\n이미 등록했다면 중복 예약하지 마. 이 항목의 공개 주소만 예약에 저장하고 15분마다 새로 열고 ‘새 요청 있음’으로 바뀔 때만 알려 줘. 같은 상태에서는 중복 알림을 보내지 마. 조회 실패는 따로 알려 줘. 비공개 주소를 저장하거나 답변을 자동 전송하지 마. 예약 등록 결과를 알려 줘.'
      copy.onclick=async()=>{
        clearCopy()
        const epoch=copyEpoch
        const active=()=>epoch===copyEpoch&&!panel.hidden
        copy.disabled=true
        status.hidden=true
        settings.hidden=false
        note.textContent='준비 중…'
        const value=(async()=>{
          const address=(await request('link')).webAddress
          const valid=/^https:\/\/[a-z\d.-]+(?::\d+)?\/(?:pickle\/)?assistant\/bird\/[a-f\d]{64}\/inbox$/i
          if(!valid.test(address)||address.includes('...'))throw Error('주소가 올바르지 않습니다. 연결 설정을 확인하세요.')
          refresh()
          if(!active())throw Error('복사 취소')
          const statusUrl=address.replace(/\/[a-f\d]{64}\/inbox$/i,'/status')
          return schedule+'\n'+statusUrl+'\n\n2. 비공개 작업함 · 예약에 이 항목을 포함하지 마.\n'+birdPrompt+'\n'+address
        })()
        try{
          const done=await writeBird(value,settings,active)
          if(active()){
            note.textContent=done?'복사 완료 · 버드 대화에만 붙여 넣으세요.':'선택된 내용을 길게 누르거나 Ctrl+C로 복사하세요.'
            close.hidden=done
            expiry=setTimeout(clearCopy,done?3500:60000)
          }
        }catch(e){
          if(active()){
            note.textContent=/^[가-힣]/.test(e.message)?e.message:'주소를 가져오지 못했습니다. 다시 눌러 주세요.'
            close.hidden=false
          }
        }finally{copy.disabled=false}
      }
      settings.onkeydown=e=>{if(e.key==='Escape')close.click()}
  }
  let pending=false,timer,version,expiry,copyEpoch=0
  function clearCopy(){
    copyEpoch++
    if(bird){
      status.hidden=false
      settings.hidden=true
      settings.querySelector('button').hidden=true
      settings.querySelector('output').textContent=''
    }
    clearTimeout(expiry)
    settings.querySelector('.address-copy')?.remove()
  }
  if(mcp){
    new MutationObserver(()=>{if(panel.hidden)clearCopy()}).observe(panel,{attributes:true,attributeFilter:['hidden']})
    window.addEventListener('pagehide',clearCopy)
  }
  async function copyAddress(address){
    if(typeof address!=='string'||!/^https:\/\/[a-z\d.-]+(?::\d+)?\//i.test(address)||
       /[•…\s]|\.{3}/.test(address)||!address.endsWith(bird?'/inbox':'/mcp')){
      throw Error('주소가 가려졌거나 올바르지 않아 복사하지 않았습니다. 새로고침 후 다시 발급하세요.')
    }
    const success=bird?'웹 작업함 주소를 복사했습니다. 버드에만 전달하세요.':'전용 MCP 주소를 복사했습니다.'
    if(!settings.open||panel.hidden)return
    const box=document.createElement('div')
    box.className='address-copy'
    box.innerHTML='<small>점만 보이면 주소 보기에서 직접 복사하세요. 60초 후 숨겨집니다.</small><footer><button type="button">다시 복사</button><button type="button">주소 보기</button></footer><textarea hidden readonly autocomplete="off" rows="4" spellcheck="false" aria-label="전용 주소"></textarea>'
    const [retry,show]=box.querySelectorAll('button')
    const field=box.querySelector('textarea')
    const reveal=()=>{
      clearTimeout(expiry)
      expiry=setTimeout(clearCopy,60000)
      field.hidden=false
      field.value=address
      field.focus()
      field.select()
      show.textContent='주소 숨기기'
      box.querySelector('small').textContent='길게 눌러 복사하거나 Ctrl+C를 누르세요. 주소를 다른 사람에게 공유하지 마세요.'
    }
    show.onclick=()=>field.hidden?reveal():clearCopy()
    retry.onclick=()=>{
      reveal()
      try{
        if(document.execCommand('copy')){
          field.hidden=true
          field.value=''
          show.textContent='주소 보기'
          status.textContent=success
          box.querySelector('small').textContent='원문을 다시 복사했습니다. 점만 보이면 주소 보기에서 직접 복사하세요.'
        }
      }catch{}
    }
    settings.append(box)
    expiry=setTimeout(clearCopy,60000)
    try{
      await navigator.clipboard.writeText(address)
      status.textContent=success
    }catch{
      status.textContent='자동 복사가 제한되었습니다. 아래에서 다시 복사해 주세요.'
      retry.focus()
    }
  }
  async function request(op,text){
    const res=await fetch('./api',{method:'POST',headers:{'x-token':key,'x-ai-relay':'1','x-ai-workflow':'1','content-type':'application/json'},
      body:JSON.stringify({action:'direct',value:{name,op,text:op==='send'?text:undefined}}),signal:AbortSignal.timeout(12000)})
    const data=await res.json()
    if(!res.ok)throw Error(data.error||'AI Relay 연결을 확인하세요.')
    return data
  }
  async function refresh(op='state'){
    if(pending){
      if(op==='link')status.textContent='상태 확인 중입니다. 잠시 후 다시 눌러 주세요.'
      return
    }
    if(op==='link'||op==='unlink')clearCopy()
    pending=true
    clearTimeout(timer)
    const text=input.value.trim()
    if(['send','connect'].includes(op))send.disabled=connect.disabled=true
    try{
      const r=await request(op,text)
      if(op==='link'&&r.address){
        await copyAddress(r.address)
        return
      }
      if(!r.messages)throw Error(r.error||'AI Relay 연결을 확인하세요.')
      if(op==='send'&&input.value.trim()===text)input.value=''
      connect.disabled=r.busy
      connect.textContent=bird?'상태 확인':mcp?'연결 확인':r.ready?'다시 연결':'연결'
      send.disabled=r.busy||!(bird?(r.enabled??r.ready):r.ready)
      if(bird){
        send.textContent='요청 등록'
        status.textContent=r.busy?(r.read?'요청 조회됨 · 승인 및 답변 대기':'버드에서 전용 주소를 열어 주세요 · 조회 대기'):
          r.error||(r.enabled||r.ready?'요청당 24시간 · 답변 후 바로 재요청 가능':help)
      }else status.textContent=r.busy?(r.ready?'답변을 기다리는 중':'연결 중'):r.error||(r.ready?(mcp?'최근 10분 내 요청 조회 확인 · MCP 작업함':'웹 연결됨 · 현재 대화에 전송합니다.'):help)
      const next=JSON.stringify(r.messages)
      if(version!==next){
        version=next
        log.replaceChildren()
        for(const m of r.messages){
          for(const [who,body] of [['나',m.text],[names[name],m.reply||m.error]]){
            if(!body)continue
            const line=document.createElement('p')
            line.textContent=who+'\n'+body
            log.append(line)
          }
        }
        log.scrollTop=log.scrollHeight
      }
      if(r.busy)timer=setTimeout(()=>refresh(),bird&&op==='state'?5000:1100)
    }catch(e){status.textContent=e.message;connect.disabled=false;send.disabled=true}
    finally{pending=false}
  }
  connect.onclick=()=>refresh('connect')
  panel.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    if(!send.disabled&&input.value.trim())refresh('send')
  }
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();send.click()}
  }
  return refresh
}
