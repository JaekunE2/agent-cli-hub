import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
const hubDir=process.env.HUB_DIR||resolve(import.meta.dirname,'../../../hub')

async function hub(path,body){
  const token=readFileSync(resolve(hubDir,'.token'),'utf8').trim()
  const res=await fetch('http://127.0.0.1:7777/api/'+path,{
    headers:{'x-token':token,'content-type':'application/json'},
    method:body?'POST':'GET',body:JSON.stringify(body),redirect:'error',
    signal:AbortSignal.timeout(20000)
  })
  const data=await res.json()
  if(!res.ok || data.ok===false) throw Error()
  return data
}

export async function bridge(action,{id,text},request=hub){
  const {terms}=await request('overview')
  const sessions=terms.filter(t=>t.exited===null && (t.codex||t.claude||t.agy))
    .map(t=>({id:Number(t.id),title:String(t.customTitle||t.title||t.agent||'세션').slice(0,60)}))
  if(action==='sessions') return {sessions}
  if(!sessions.some(s=>s.id===id)) return {error:'활성 에이전트 세션을 선택하세요.'}
  if(action==='read'){
    const {lines}=await request('term/read?id='+id+'&lines=30')
    return {text:lines.join('\n').trim().slice(-4000)}
  }
  if(action!=='draft'||typeof text!=='string'||!text.trim()||text.length>8000||
     /[\x00-\x1f\x7f-\x9f]/.test(text)) return {error:'일반 텍스트 한 줄만 전달할 수 있습니다.'}
  await request('term/send',{id,text,submit:false})
  return {notice:'세션 입력란에 넣었습니다. 해당 세션에서 검토하세요.'}
}
