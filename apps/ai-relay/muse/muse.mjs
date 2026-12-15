import {createHash} from 'node:crypto'
import {markdown} from '../markdown.mjs'
import {attachments} from './files.mjs'
import {setTimeout as delay} from 'node:timers/promises'

// Muse puts document chips before the speaker label in the transcript.
function promptBody(value){
  return value.replace(/^(?:[^\r\n]{1,200}\.\w{1,12}\r?\n(?:Text|Document|PDF|File|텍스트|문서|파일)\r?\n){0,10}(?:나|You|User message)\s*[:：]\s*/i,'').trim()
}

function attachmentKey(url,prompt,reply){
  if(!url||!prompt||!reply)return {}
  const pair=[url,promptBody(prompt),reply.trim()]
  return {attachmentKey:createHash('sha256').update(JSON.stringify(pair)).digest('hex')}
}

function matches([sent,answer],text){
  if(sent?.role!=='user'||answer?.role!=='assistant'||!answer.text||sent.truncated||answer.truncated)return false
  const normal=s=>s.replace(/\s+/g,' ').trim()
  return normal(promptBody(sent.text))===normal(text)
}

export async function muse(driver,action,{text,file,files:list,index,title,context},events={}){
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
  if(action==='chat'||action==='context'||action==='recover'){
    const state=await ensure()
    if(state.connected===false)return {ready:true,...state}
  }
  if(action==='context'){
    await driver.prepareContext?.()
    return {context:await driver.context()}
  }
  if(action==='recover'){
    if(!context||!text||!driver.recoveryPair)throw Error()
    const current=await driver.context().catch(()=>null)
    if(!current||current===context)return {pending:true}
    const {previous,approval,messages}=await driver.recoveryPair()
    if(approval)return {needsApproval:true}
    if(messages.at(-1)?.role==='user')return {pending:true}
    if(previous!==context||!matches(messages,text))return {contextChanged:true}
    await delay(800)
    if(current!==await driver.context().catch(()=>null))return {pending:true}
    return {context:current,reply:messages[1].text.trim()}
  }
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
    return {ready:true,...await link(),messages:messages.map(({role,text},i)=>({
      role,text,...(role==='user'&&messages[i+1]?.role==='assistant'?attachmentKey(result.threadUrl,text,messages[i+1].text):{})
    })),truncated}
  }
  if(action!=='chat'||typeof text!=='string'||!text.trim())
    return {error:'질문을 입력하세요.'}
  let files
  try{
    const input=list===undefined?(file?[file]:[]):list
    if(!Array.isArray(input))throw Error()
    const packed=markdown(text)
    text=packed.text
    files=attachments([...input,...(packed.files||[])])
  }
  catch{return {error:'첨부 파일을 확인하세요. 최대 10개, 합계 20MB입니다.'}}
  const beforeFill=context===undefined?undefined:async()=>{
    if(!context||await driver.context()!==context)throw Object.assign(Error(),{contextChanged:true})
  }
  const r=await driver.chat(text.trim(),{files,...events,beforeFill:async()=>{
    if((await driver.connection?.())?.connected===false)throw Error('Muse 연결 끊김')
    await beforeFill?.()
  }}).catch(async error=>{
    if(error.attachment)return {attachment:true}
    if(error.contextChanged)throw error
    if(!error.dispatched&&(await driver.connection?.())?.connected===false)return {offline:true}
    throw error
  })
  if(r.attachment)return {error:'Muse에서 첨부 완료를 확인하지 못해 전송을 멈췄습니다. 첨부 목록을 확인하세요.'}
  if(r.offline)return {ready:true,connected:false,notice:'전송 직전에 Muse 연결이 끊겼습니다.'}
  if(r.needsApproval) return {error:'Chrome에서 승인 요청을 확인하세요.'}
  if(r.rejected){
    const reason=({401:'로그인을 다시 확인하세요.',403:'접근 권한을 확인하세요.',429:'요청 한도에 도달했습니다.'})[r.rejected]
    return {error:'Muse 전송 요청 오류 (HTTP '+r.rejected+'). '+(reason||'재전송 전에 대화 기록을 확인하세요.')}
  }
  if(r.serviceError)return {error:'Muse 서비스 오류(HTTP '+r.serviceError+')가 반복돼 답변을 확인하지 못했습니다. 다시 보내기 전에 대화를 새로고침하세요.',timedOut:true}
  if(r.timedOut)return {error:'Muse 답변 대기 시간이 지났습니다. 다시 보내기 전에 새로고침으로 대화를 확인하세요.',timedOut:true}
  if(r.error||!r.reply) throw Error()
  if(!context)return {reply:r.reply,timings:r.timings,...(files.length?attachmentKey(r.threadUrl,text,r.reply):{})}
  if(!driver.readChat)throw Error()
  // Read the same completed turn after a late UI update. Never re-submit a prompt.
  for(let i=0;i<8;i++){
    if(i||r.settledWhileStreaming)await delay(400)
    const current=await driver.context().catch(()=>null)
    if(!current)continue
    const {messages}=await driver.readChat(2)
    const [sent,answer]=messages.slice(-2)
    if(!matches([sent,answer],text))continue
    if(current===await driver.context().catch(()=>null))
      return {reply:answer.text.trim(),timings:r.timings,context:current}
  }
  throw Error()
}
