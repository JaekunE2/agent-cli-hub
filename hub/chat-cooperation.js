'use strict'
const {randomUUID}=require('node:crypto')
const {redactSecrets}=require('./ai-delegation')
const agents=['claude','codex','agy']
const active=new WeakSet()

function choose(mode,main,cfg){
  if(!cfg||cfg.mode==='off')return []
  const allowed=cfg.allowedAgents.filter(a=>agents.includes(a)&&a!==main)
  if(mode==='parallel')return allowed.length>=2?allowed.slice(0,2):[]
  if(mode==='auto')return allowed.slice(0,1)
  return allowed.includes(mode)?[mode]:[]
}

function start({hub,term,mode,text,save,finish,post=fetch}){
  if(active.has(term))return '이전 협업이 진행 중입니다.'
  const agents=choose(mode,hub.agentOf?.(term)||term.agent||term.meta?.agent,hub.aiDelegation?.getConfig())
  if(!agents.length)return '설정 → AI 간 호출에서 다른 AI를 허용하세요. 병렬은 2명이 필요합니다.'
  const sessionId=hub.termSessionId(term)||'',termId=String(term.id)
  const batch=randomUUID()
  const ts=Date.now()
  async function review(agent,i){
    const id='dc-coop-'+batch+'-'+agent
    const role=i?'누락된 테스트와 예외 상황':'설계 위험과 개선 방안'
    const question=redactSecrets('독립 검토 · '+role+'을 짧게 보고하세요. 실행이나 수정은 금지합니다.\n'+text.slice(0,5000))
    const entry={id,sessionId,termId,agent,question,startedAt:ts,ts,afterIndex:-1,cooperation:true,
      compareId:agents.length>1?'cmp-coop-'+batch:''}
    try{
      const res=await post('http://127.0.0.1:'+hub.port+'/api/transcript/sidechat',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(420000),
        headers:{'x-token':hub.token,'content-type':'application/json'},
        body:JSON.stringify({...entry,callId:id,expectedStartedAt:term.startedAt||term.meta?.spawnedAt,
          cwd:term.cwd||term.meta?.cwd,caller:'ai',fast:true})
      })
      const data=await res.json()
      if(res.ok && data.ok && data.reply) return {id,agent,reply:data.reply}
      if(!res.ok&&!data.jobId)save({...entry,status:'error',error:data.error||'검토 요청 실패'})
    }catch{
      const job=[...(hub._sidechatJobs?.values()||[])].find(j=>j.coopId===id)
      if(!job)save({...entry,status:'error',error:'협업 연결을 확인하세요. 자동 재전송하지 않습니다.'})
    }
  }
  active.add(term)
  setImmediate(()=>Promise.allSettled(agents.map(review))
    .then(rows=>finish?.(rows.map(r=>r.value).filter(Boolean)))
    .catch(()=>console.warn('Hub review handoff unavailable'))
    .finally(()=>active.delete(term)))
  return ''
}
module.exports={choose,start}
