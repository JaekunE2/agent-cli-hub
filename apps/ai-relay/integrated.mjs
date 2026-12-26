import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {saveWithRetry} from './checkpoint.mjs'
import {plan,agent,clean} from './integrated-plan.mjs'
import {connect} from './integrated-agents.mjs'
import {run} from './integrated-run.mjs'
import {revision,reviewSettings,settle} from './integrated-review.mjs'
import {advance} from './discussion.mjs'

export function integrated(root,busy,open=connect,limit=()=>undefined){
  const options=()=>reviewSettings(limit())
  function review(v){
    const settings=reviewSettings(v.limit??options().limit)
    if(settings.limit>options().limit)throw Error('설정한 최대 검토 횟수를 초과했습니다.')
    return settings
  }
  const file=join(root,'integrated.json')
  let job={}
  try{
    job=JSON.parse(readFileSync(file,'utf8'))
    if(job.running||job.status==='외부 답변 대기'){
      job.running=false
      const pending=job.steps.filter(r=>!r.result)
      const unknown=pending.filter(r=>r.state)
      for(const r of unknown)r.state='재시작 · 수신 미확인'
      if(job.stop)job.status='중지'
      else if(unknown.length)job.status='확인 필요'
      else{
        advance(job)
        job.status=(!pending.length&&settle(job))||'일시정지'
      }
      save()
    }
  }catch(e){if(e.code!=='ENOENT')throw Error('통합 작업 기록을 확인하세요.')}
  function save(){
    saveWithRetry(()=>writeFileSync(file+'.tmp',JSON.stringify(job),{mode:0o600,flush:true}))
    saveWithRetry(()=>renameSync(file+'.tmp',file))
  }
  function start(next){
    if(job.running||busy())throw Error('먼저 진행 중인 협업을 마쳐 주세요.')
    const prev=job
    job={...next,running:true,status:'진행 중',pause:false,stop:false}
    try{save()}catch(e){job=prev;throw e}
    const current=job
    void run(job,open(job,()=>current.stop),save)
  }
  return (v={})=>{
    if(!v.op)return v.options?{...job,reviewLimit:options().limit}:job
    if(v.id!==job.id)throw Error('작업이 변경되었습니다. 다시 확인하세요.')
    if(v.op==='start'){
      const next=plan(v)
      if(v.continuous===true&&next.mode!=='discussion')next.review=review(v)
      start({...next,id:randomUUID()})
    }else if(job.running){
      if(v.op==='finish'&&(job.mode==='discussion'||job.review)&&!job.stop&&!job.pause){
        job.finish=true
        job.status=job.review?'이번 최종 검수 후 정리':'현재 의견 교환 후 정리'
        save()
        return job
      }
      if(v.op==='stop')job.stop=true
      else if(v.op==='pause')job.pause=true
      else throw Error('진행 중인 작업입니다.')
      job.status=job.stop?'추가 전달 중지 중':'현재 단계 후 일시정지'
      save()
    }else if(v.op==='follow'&&job.mode==='discussion'&&job.status==='토의 완료'){
      if(v.after!==job.steps.length)throw Error('토의가 갱신됐습니다. 최신 내용을 확인하세요.')
      const {members,account,adaptive,steps}=plan({mode:'discussion',goal:clean(v.question,500),account:v.account,members:v.members,adaptive:v.adaptive})
      start({...job,members,account,adaptive,finish:false,steps:[...job.steps,...steps]})
    }else if(v.op==='resume'&&['일시정지','확인 필요'].includes(job.status)){
      const steps=structuredClone(job.steps)
      const next=steps.find(r=>!r.result)
      if(!next)throw Error('완료할 단계가 없습니다.')
      if(v.by)next.by=agent(v.by)
      if(job.parallel&&!steps[0].result&&!steps[1].result&&steps[0].by===steps[1].by)
        throw Error('병렬 분석은 조사와 다른 AI를 선택하세요.')
      let participants={}
      if(job.mode==='discussion'){
        const start=steps.findLastIndex(s=>s.question)
        const members=[...job.members]
        if(next!==steps.at(-1)){
          const slot=(steps.indexOf(next)-start)%members.length
          members[slot]=next.by
          for(let i=steps.indexOf(next);i<steps.length-1;i+=members.length)steps[i].by=next.by
          if(slot===0)steps.at(-1).by=next.by
        }
        if(new Set(members).size!==members.length)throw Error('토의 참여자가 겹칩니다.')
        participants={members}
      }
      const writer=steps.find(r=>r.title==='초안 작성')?.by
      if(steps.some((r,i)=>r.title.startsWith('G')&&r.by===(r.title.startsWith('G1')?writer:steps[i-1].by)))
        throw Error('작성자와 검수자를 분리하세요.')
      for(const r of steps)if(!r.result){delete r.failed;delete r.feedback;delete r.state;delete r.prompt;delete r.reply}
      start({...job,...participants,steps})
    }else if(v.op==='improve'&&['승인 대기','보완 필요'].includes(job.status)){
      if(v.after!==job.steps.length)throw Error('작업이 갱신됐습니다. 최신 내용을 확인하세요.')
      const settings={...review(v),offset:job.steps.length,explore:job.status==='승인 대기'}
      start({...job,review:settings,finish:false,steps:[...job.steps,...revision(job,settings)]})
    }else if(v.op==='approve'&&job.status==='승인 대기'){
      job.status='완료'
      try{save()}catch(e){job.status='승인 대기';throw e}
    }else throw Error('작업 상태를 확인하세요.')
    return job
  }
}
