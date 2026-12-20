import {$,setup} from './integrated-form.js'
import {paint,record} from './integrated-board.js'

export function mount(key){
  let job={},pending=false,timer,version,preview
  const alert=$('flowAlert')
  async function request(value={}){
    if(pending){
      if(value.op)alert.textContent='상태 확인 중입니다. 잠시 후 다시 눌러 주세요.'
      return
    }
    if(value.op==='follow'){
      const team=selectedTeam(value.question)
      if(!team)return
      value={...value,...team}
    }
    if(value.op==='start'&&job.id&&!confirm('최근 작업 기록을 새 작업으로 바꿀까요? 필요한 결과를 먼저 저장하세요.'))return
    clearTimeout(timer)
    pending=true
    if(value.op)alert.textContent=''
    const field=$('flowForm').querySelector('fieldset')
    try{
      const r=await fetch('./api',{method:'POST',headers:{'x-token':key,'x-ai-relay':'1','x-ai-workflow':'1','content-type':'application/json'},
        body:JSON.stringify({action:'integrated',value:{...value,id:job.id}}),signal:AbortSignal.timeout(12000)})
      const data=await r.json()
      if(!r.ok||data.error)throw Error(data.error||'Hub와 AI Relay 버전을 확인하세요.')
      const hash=JSON.stringify(data)
      job=data
      if(version!==hash){paint(job.id?job:{preview},request);version=hash}
      if(value.op==='start'||value.op==='resume'||value.op==='follow')$('integratedPanel').scrollTop=0
    }catch(e){alert.textContent=e.message+' · 새로고침으로 수신 여부를 확인하세요.'}
    finally{
      pending=false
      field.disabled=!!job.running
      if(job.running)timer=setTimeout(()=>{if(!$('integratedPanel').hidden)request()},1800)
    }
  }
  const selectedTeam=setup(request,(roles,parallel,talk,rounds)=>{
    const [research,writer,review,final]=roles
    const pairs=[['자료 조사',research],['초안 작성',writer],['G1 중간 검수',review],['최종본 작성',writer],['G2 최종 검수',final]]
    if(parallel)pairs.splice(1,0,['독립 분석',review])
    preview=talk?[...Array.from({length:rounds},(_,n)=>roles.map((by,i)=>({
      by,title:(rounds>1?(n+1)+'차 · ':'')+(['','반론 검토','대안 비교','위험 검토','실행 계획','최종 검증'][n]||(i?'의견 교환':'첫 의견'))
    }))).flat(),{title:'토의 정리',by:roles[0]}]
      :pairs.map(([title,by])=>({title,by}))
    if(!job.id)paint({preview,goal:talk?'토의할 주제를 적고 시작하세요.':''},request)
  })
  $('flowRefresh').onclick=()=>{alert.textContent='';request()}
  $('flowDownload').onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([record(job)],{type:'text/markdown'}))
    a.download='AI-Relay-'+job.id+'.md'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  }
  $('flowMemory').onclick=()=>{
    const text=record(job)
    if(typeof parent.openProjectMemory!=='function'||typeof parent.openFolderPickerDialog!=='function'){
      alert.textContent='Hub에서 프로젝트 기억을 열거나 Markdown으로 받으세요.'
      return
    }
    parent.openFolderPickerDialog('',cwd=>parent.openProjectMemory(cwd,text,'AI Relay '+job.id))
  }
  return request
}
