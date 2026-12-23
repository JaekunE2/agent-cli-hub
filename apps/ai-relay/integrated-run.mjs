import {advance} from './discussion.mjs'
import {verdict} from './improve.mjs'
import {instruction,clean} from './integrated-plan.mjs'

export async function run(job,ask,save){
  async function step(row){
    row.state='진행 중'
    save()
    try{
      const prompt=clean(instruction(job,row),6000)
      const answer=await ask(row.by,prompt,status=>{row.state=status})
      if(job.stop)return
      const result=clean(answer,6000)
      if(row.title.startsWith('G')){
        const decision=verdict(result)
        if(!['목표 충족','보완 필요'].includes(decision)){
          row.feedback=result
          throw Error(decision+' · 검토 내용을 확인하세요.')
        }
        row.decision=decision
      }
      row.result=result
      row.state=row.decision||'완료'
    }catch(e){
      row.state='연결과 수신 여부를 확인하세요.'
      if(/^[가-힣]|^(Dots|Muse) /.test(e.message)){
        try{row.state=clean(e.message,400)}catch{}
      }
      row.failed=true
    }
    save()
  }
  try{
    while(!job.stop){
      const row=job.steps.find(r=>!r.result)
      if(!row){
        if(job.mode==='discussion'){job.status='토의 완료';return}
        const gate=job.steps.at(-1)
        if(gate.decision==='목표 충족'){job.status='승인 대기';return}
        if(job.steps.length>=7){job.status='보완 필요';return}
        job.steps.push({title:'추가 수정',by:job.steps.at(-2).by},{title:'G2 재검수',by:gate.by})
        continue
      }
      if(job.pause){job.status='일시정지';return}
      const group=job.parallel&&row===job.steps[0]?job.steps.slice(0,2).filter(r=>!r.result):[row]
      const results=await Promise.allSettled(group.map(step))
      if(job.stop)break
      if(results.some(r=>r.status==='rejected'))throw Error()
      if(group.some(r=>r.failed)){job.status='확인 필요';return}
      advance(job)
    }
  }catch{
    job.status='기록 저장 실패'
  }finally{
    if(job.stop)job.status='중지'
    for(const r of job.steps)if(!r.result&&!r.failed&&r.state)r.state='수신 미확인'
    job.running=false
    try{save()}catch{job.status='기록 저장 실패'}
  }
}
