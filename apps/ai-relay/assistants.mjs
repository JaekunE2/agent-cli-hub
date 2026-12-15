import {markdown} from './markdown.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {local,hub,hubDir} from './config.mjs'

export async function raw(name,action,c,text){
  const muse=name==='muse', status=action==='status'
  const packed=action==='send'||action==='recover'?markdown(text):{text}
  text=packed.text
  const route=muse?action==='send'?'chat':action:'api/dots/'+(action==='history'?'messages':packed.files?'send-files':action)
  const headers={'content-type':'application/json'}
  if(muse)headers['x-muse-dots']='1'
  else headers['x-token']=readFileSync(join(hubDir,'.token'),'utf8').trim()
  const body=muse?{account:c.account,text,context:c.context}:action==='send'?{message:text,includeHubSessions:false,relayKey:c.relayKey}:{limit:20,fresh:true}
  if(action==='send'&&packed.files)body.files=packed.files
  const get=status&&!muse
  const r=await fetch('http://'+local+':'+(muse?4791:hub)+'/'+route,{
    headers,method:get?'GET':'POST',body:get?undefined:JSON.stringify(body),redirect:'error',
    signal:AbortSignal.timeout(status?18000:300000)
  })
  if(!r.ok)throw Error()
  const d=await r.json()
  if(d.error||d.ok===false)throw Error()
  return d
}
async function request(name,action,c,text){
  const muse=name==='muse',status=action==='status'
  const d=await raw(name,action,c,text)
  if(muse&&d.connected===false&&action!=='history')throw Object.assign(Error('Muse 실시간 연결 불가'),{offline:true})
  if(status)return muse?d.ready:['cli','auth'].every(id=>d.steps?.some(s=>s.id===id&&s.done))
  if(d.ready===false)throw Error()
  if(action==='send')return {reply:muse?d.reply:'Dots에 전송했습니다. 잠시 뒤 대화를 새로고침하세요.'}
  return {messages:d.messages.map(m=>({user:(m.from||m.role)==='user',text:m.text}))}
}

export async function check(c){
  const results={}
  await Promise.all(['muse','dots'].map(async name=>{
    try{results[name]=await request(name,'status',c)?'준비됨':'로그인 또는 설치 필요'}
    catch(e){results[name]=e.offline?'실시간 연결 불가':'연결 확인 필요'}
  }))
  return results
}
export async function dispatch(c,{name,action,text},call=request){
  if(!['muse','dots'].includes(name)||!c[name]||!['send','history'].includes(action))
    throw Error('허용되지 않은 요청입니다.')
  if(action==='send'&&(typeof text!=='string'||!text.trim()||text.length>50000))
    throw Error('질문은 1~50000자로 입력하세요.')
  try{return await call(name,action,c,text)}
  catch(e){
    if(e.offline)throw Error('Muse 실시간 연결이 끊겨 전송하지 않았습니다.')
    throw Error('비서 연결과 로그인 상태를 확인하세요. 재전송 전 대화를 확인하세요.')
  }
}
