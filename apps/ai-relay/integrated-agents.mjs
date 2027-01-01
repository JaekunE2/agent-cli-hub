import {createHmac,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {local,hub,hubDir} from './config.mjs'
import {direct} from './direct.mjs'
import {directAgent} from './integrated-plan.mjs'
import {peers} from './peers.mjs'
import {nativeGate} from './native-team.mjs'

const token=()=>readFileSync(join(hubDir,'.token'),'utf8').trim()
export const nativeTeam=nativeGate(hub,(label,raw='')=>{
  const key=token()
  if(!key)throw Error()
  return createHmac('sha256',key).update(label).update(raw).digest()
})
// This contract is verified by the native Hub's single-use relay workflow gate.
export function signWorkflow(key,{workflowId,issuedAt,agent,question}){
  return createHmac('sha256',key)
    .update(JSON.stringify(['relay-workflow-v1',workflowId,issuedAt,agent,question])).digest('hex')
}
export function authorized(key){
  if(!key)return false
  const secret=token()
  if(!secret)return false
  const scoped=createHmac('sha256',secret).update('integrated-team-v1').digest('hex')
  const value=Buffer.from(key)
  return [secret,scoped].some(s=>value.length===Buffer.byteLength(s)&&timingSafeEqual(value,Buffer.from(s)))
}
export async function request(path,data,proof){
  const res=await fetch('http://'+local+':'+hub+'/api/'+path,{
    method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(data?600000:15000),
    headers:{'x-token':token(),...(proof&&{'x-relay-workflow':proof}),'content-type':'application/json'},
    body:data?JSON.stringify(data):undefined
  })
  const result=await res.json()
  if(!res.ok||result.error||result.ok===false)throw Error(result.error||'Hub 연결을 확인하세요.')
  return result
}

export async function inbox(name,op,text,stopped){
  const call=(action,data)=>request('plugins/pickle/assistant',{name,op:action,...data})
  if(op==='link'||op==='unlink'||op==='state')return call(op)
  if(name==='bird'&&op==='post'){
    await call('queue',{text,direct:true})
    return call('state')
  }
  if(op==='connect'){
    const state=await call('state')
    if(name==='bird'){
      if(!state.enabled)throw Error('버드 전용 주소를 먼저 발급하세요.')
      return
    }
    if(!state.ready)throw Error('비서가 최근 10분 동안 요청을 조회하지 않았습니다. MCP에서 next_request를 호출한 뒤 다시 연결하세요.')
    return
  }
  if(stopped())throw Error('중지')
  const {id,until}=await call('queue',{text})
  try{
    for(let i=0;!stopped()&&(name==='bird'?Date.now()<until:i<150);i++){
      await sleep(name==='bird'?5000:2000)
      const {reply}=await call('result',{id})
      if(reply)return reply
    }
    throw Error('답변 대기가 끝났습니다. 재전송 전에 비서의 처리 여부를 확인하세요.')
  }finally{await call('cancel',{id}).catch(()=>{})}
}

async function pickle(text,stopped,progress){
  const base='plugins/pickle'
  const {item}=await request(base+'/add',{title:'통합 AI 사용 · 검토 요청',text,by:'web'})
  if(!/^P\d+$/.test(item?.id))throw Error('피클 작업 등록 여부를 확인하세요.')
  progress('피클 '+item.id+' · 완료 대기')
  for(let i=0;i<120&&!stopped();i++){
    await sleep(5000)
    if(stopped())return
    const {item:task}=await request(base+'/show/'+item.id)
    if(task.status==='blocked')throw Error('피클 '+item.id+' 작업함에서 요청 사항을 확인하세요.')
    if(task.status==='dropped'||task.messages?.some(m=>m.from==='me'))throw Error('피클 작업이 변경되었습니다.')
    if(task.status==='done')return task.messages?.filter(m=>m.from==='pickle').at(-1)?.text
  }
  throw Error('피클 작업함에서 '+item.id+' 상태를 확인하세요.')
}

export function connect(config,stopped){
  const chat={}
  return async(name,text,progress)=>{
    if(directAgent(name)){
      progress('비서 답변 대기')
      return direct.ask(name,text,stopped)
    }
    if(name==='Pickle')return pickle(text,stopped,progress)
    if(name==='Dots'||name==='Muse'){
      chat[name]??=await peers(config.account,stopped,undefined,undefined,undefined,undefined,name)
      if(!stopped())return chat[name](name,text,progress)
      return
    }
    progress('Hub 승인 또는 답변 대기')
    const data={question:text,agent:name,caller:'ai',stream:false,allowReadTools:false,
      workflowId:config.id,issuedAt:Date.now()}
    const {reply}=await request('transcript/sidechat',data,signWorkflow(token(),data))
    if(reply==='(응답 없음)')throw Error('응답을 확인할 수 없습니다.')
    return reply
  }
}
