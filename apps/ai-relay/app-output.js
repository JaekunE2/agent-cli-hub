const base=a=>'/api/apps/'+encodeURIComponent(a.id)
import {hubWindow} from './team.js'
const api=(path,opts)=>hubWindow().api(path,{requireOk:true,...opts})

export async function showResult(app,out,run){
  const ticket=out.ticket=Symbol()
  out.textContent='최근 결과 확인 중…'
  const path=base(app)
  const files=await api(path+'/files')
  if(!run)run=(await api(path+'/runs')).runs?.[0]
  if(ticket!==out.ticket)return
  const row=document.createElement('pre')
  row.textContent=[run?.errorSummary,run?.stdout,run?.stderr].filter(Boolean).join('\n').slice(-3000)
    ||({ok:'실행 완료',running:'실행 중',error:'실행 실패'}[run?.status]||'아직 실행 결과가 없습니다.')
  out.replaceChildren(row)
  const latest=files.data?.[0]
  if(latest){
    const result=await api(path+'/data?file='+encodeURIComponent(latest.name))
    if(ticket!==out.ticket)return
    row.textContent+='\n'+latest.name+'\n'+JSON.stringify(result.data,null,2).slice(0,3000)
  }
  const view=files.views?.[0]
  if(view&&ticket===out.ticket){
    const blob=await api(path+'/view/'+encodeURIComponent(view.name),{responseAsBlob:true})
    if(!out.isConnected||ticket!==out.ticket||!blob?.type?.startsWith('text/html'))return
    const frame=document.createElement('iframe')
    frame.title=view.name
    frame.setAttribute('sandbox','')
    frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">'+await blob.text()
    if(ticket===out.ticket)out.append(frame)
  }
}
export async function runAction(app,act,out){
  out.ticket=Symbol()
  out.textContent='실행 요청 중…'
  const path=base(app)
  let {run}=await api(path+'/run',{method:'POST',body:{actionId:act.id,params:{}}})
  out.textContent='실행 중 · '+act.label
  for(let i=0;run.status==='running'&&i<60;i++){
    await new Promise(resolve=>setTimeout(resolve,1500))
    if(!out.isConnected)return
    const list=await api(path+'/runs')
    run=list.runs.find(r=>r.runId===run.runId)||run
  }
  if(out.isConnected)await showResult(app,out,run)
}
