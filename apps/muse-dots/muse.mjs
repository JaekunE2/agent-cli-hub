import {setTimeout as delay} from 'node:timers/promises'

export async function muse(driver,action,{text,file,index,title,context},events={}){
  const {loggedIn}=action==='login'?await driver.login(300000):await driver.status()
  if(action==='status'||!loggedIn) return {ready:loggedIn}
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
    return {ready:true,messages:messages.map(({role,text})=>({role,text})),truncated}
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
  const r=await driver.chat(text.trim(),{files,...events,beforeFill})
  if(r.needsApproval) return {error:'Chrome에서 승인 요청을 확인하세요.'}
  if(r.error||r.timedOut||!r.reply) throw Error()
  if(context&&r.settledWhileStreaming)throw Error()
  return {reply:r.reply,timings:r.timings,context:context?await driver.context():undefined}
}
