import {assess,reviewRule} from './improve.mjs'
import {defaults} from './config.mjs'

export function reviewSettings(limit=defaults.continuousReviews){
  if(!Number.isInteger(limit)||limit<1||limit>30)throw Error('최종 검수는 1~30회로 설정하세요.')
  return {continuous:true,round:1,limit}
}

export function reviewInstruction(job,row){
  if(!job.review)return ''
  const review=job.review
  if(row.title.startsWith('G2'))return reviewRule(review,false)
  if(row.round&&review.explore)return reviewRule(review,true)
  return ''
}

export function revision(job,review){
  const [writer,gate]=job.steps.slice(-2)
  const round=review.round
  return [{title:(review.explore?'추가 개선':'추가 수정')+' · '+round+'차',by:writer.by,round},
    {title:'G2 재검수 · '+round+'차',by:gate.by,round}]
}

// Called only at a durable boundary with no unanswered steps.
export function settle(job){
  const {steps,review}=job
  if(job.mode==='discussion')return '토의 완료'
  const gate=steps.at(-1),draft=steps.at(-2)
  const pass=gate.decision==='목표 충족'
  if(!review){
    if(pass)return '승인 대기'
    if(steps.length>=7)return '보완 필요'
    steps.push({title:'추가 수정',by:draft.by},{title:'G2 재검수',by:gate.by})
    return
  }
  const outcome=pass?'승인 대기':'보완 필요'
  const norm=s=>s.replace(/\s+/g,'').toLowerCase()
  const repeated=steps.slice(review.offset||0,-2).some((r,i)=>r.title.startsWith('G2')&&
    norm(r.result)===norm(gate.result)&&norm(steps[(review.offset||0)+i-1].result)===norm(draft.result))
  if(job.finish||repeated){
    review.reason=job.finish?'사용자 요청으로 정리':'같은 수정안과 검토 반복'
    return outcome
  }
  assess(review,gate.result,null,draft.result)
  if(review.finish){
    review.reason??='자동 검토 한도 도달'
    return outcome
  }
  steps.push(...revision(job,review))
}
