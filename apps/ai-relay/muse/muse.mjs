import {setTimeout as delay} from 'node:timers/promises'

export async function muse(driver,action,{text,file,index,title,context},events={}){
  const {loggedIn}=action==='login'?await driver.login(300000):await driver.status()
  if(!loggedIn)return {ready:false}
  const link=async()=>await driver.connection?.(5000)||{}
  const ensure=async()=>{
    const state=await link()
    return state.connected===false&&driver.maintain?driver.maintain():state
  }
  if(action==='status')return {ready:true,...await ensure()}
  if(action==='reconnect'){
    const status=await link()
    if(status.connected!==false)return {ready:true,...status}
    const notice=await driver.reconnect?.()
    if(notice)return {ready:true,...status,notice}
    return {ready:true,...await link()}
  }
  if(action==='chat'||action==='context'){
    const state=await ensure()
    if(state.connected===false)return {ready:true,...state}
  }
  if(action==='context')return {context:await driver.context()}
  if(action==='list') return {chats:(await driver.listChats()).chats}
  if(action==='new'){
    if(!(await driver.newChat()).fresh) return {error:'새 대화를 확인하지 못했습니다. Chrome에서 확인하세요.'}
    return {messages:[]}
  }
  let previous
  if(action==='open'){
    const {chats}=await driver.listChats()
    const target=chats.find(c=>c.index===index&&c.title===title)
    if(!target) return {error:'목록을 새로고침하세요.'}
    if(!target.active){
      previous=await driver.readChat(30)
      await driver.openChat(index)
    }
  }
  if(['open','history','restore','login'].includes(action)){
    if(action==='restore'||action==='history')await ensure()
    let result=await driver.readChat(30)
    const stale=()=>previous?.threadUrl&&(
      result.threadUrl===previous.threadUrl||
      (result.messages.length&&result.messages.at(-1).text===previous.messages.at(-1)?.text))
    for(let i=0;i<20&&(stale()||!result.messages.length);i++){
      await delay(250)
      result=await driver.readChat(30)
    }
    if(stale())return {error:'대화 전환을 확인하지 못했습니다. 새로고침하세요.'}
    const {messages,truncated}=result
    return {ready:true,...await link(),messages:messages.map(({role,text})=>({role,text})),truncated}
  }
  if(action!=='chat'||typeof text!=='string'||!text.trim()||text.length>8000)
    return {error:'질문을 1~8000자로 입력하세요.'}
  const files=[]
  if(file){
    const {name,buffer}=file
    if(typeof name!=='string'||!/^[^\\/:\x00-\x1f]{1,180}$/.test(name)||
      typeof buffer!=='string'||!buffer||/[^a-zA-Z0-9+/=]/.test(buffer)||
      Buffer.from(buffer,'base64').length>5242880) return {error:'5MB 이하의 파일 하나를 선택하세요.'}
    files.push({name,buffer,mimeType:'application/octet-stream'})
  }
  const beforeFill=context===undefined?undefined:async()=>{
    if(!context||await driver.context()!==context)throw Error()
  }
  const r=await driver.chat(text.trim(),{files,...events,beforeFill:async()=>{
    if((await driver.connection?.())?.connected===false)throw Error('Muse 연결 끊김')
    await beforeFill?.()
  }}).catch(async error=>{
    if(!error.dispatched&&(await driver.connection?.())?.connected===false)return {offline:true}
    throw error
  })
  if(r.offline)return {ready:true,connected:false,notice:'전송 직전에 Muse 연결이 끊겼습니다.'}
  if(r.needsApproval) return {error:'Chrome에서 승인 요청을 확인하세요.'}
  if(r.rejected){
    const reason=({401:'로그인을 다시 확인하세요.',403:'접근 권한을 확인하세요.',429:'요청 한도에 도달했습니다.'})[r.rejected]
    return {error:'Muse 전송 요청 오류 (HTTP '+r.rejected+'). '+(reason||'재전송 전에 대화 기록을 확인하세요.')}
  }
  if(r.serviceError)return {error:'Muse 서비스 오류(HTTP '+r.serviceError+')가 반복돼 답변을 확인하지 못했습니다. 다시 보내기 전에 대화를 새로고침하세요.',timedOut:true}
  if(r.timedOut)return {error:'Muse 답변 대기 시간이 지났습니다. 다시 보내기 전에 새로고침으로 대화를 확인하세요.',timedOut:true}
  if(r.error||!r.reply) throw Error()
  if(!context)return {reply:r.reply,timings:r.timings}
  const tag=text.match(/^\[AI Relay [a-f0-9]{12}\]/)?.[0]
  const complete=value=>tag&&value?.trim().startsWith(tag)&&value.trim().endsWith('[/끝]')
  if(!r.settledWhileStreaming&&(!tag||complete(r.reply))){
    try{return {reply:r.reply,timings:r.timings,context:await driver.context()}}catch{}
  }
  if(!tag)throw Error()
  // Read the same completed turn after a late UI update. Never re-submit a prompt.
  for(let i=0;i<8;i++){
    await delay(400)
    const current=await driver.context().catch(()=>null)
    if(!current)continue
    const {messages}=await driver.readChat(2)
    const [sent,answer]=messages.slice(-2)
    if(sent?.role!=='user'||!sent.text.includes(tag)||answer?.role!=='assistant')continue
    const plain=!r.settledWhileStreaming&&!/\[AI Relay |\[\/끝\]/i.test(r.reply)&&answer.text.trim()===r.reply.trim()
    if(!plain&&!complete(answer.text))continue
    if(current===await driver.context().catch(()=>null))
      return {reply:plain?tag+'\n'+answer.text.trim()+'\n[/끝]':answer.text.trim(),timings:r.timings,context:current}
  }
  throw Error()
}
