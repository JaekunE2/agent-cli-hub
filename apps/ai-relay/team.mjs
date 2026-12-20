import {reviewFor,reviewRule,assess,reviewLimit} from './improve.mjs'
import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {hubDir} from './config.mjs'
const {redactSecrets}=createRequire(import.meta.url)(resolve(hubDir,'ai-delegation.js'))
import {resumePeers as peers} from './peers.mjs'

function check(text){
  if(!text||text.length>50000||redactSecrets(text)!==text||/hub-(dispatch|pickle|read|artifact|schedule)|\[AI Relay /i.test(text))
    throw Error('빈 내용, 길이 초과, 민감 정보 또는 자동 실행 명령을 확인하세요.')
}
const other=name=>name==='Dots'?'Muse':'Dots'
// Only the initiating assistant can finish an unaddressed exchange.
function asksAgain(text,peer){
  if(/^(?:최종\s*(?:답변|결과|안)|작업\s*완료|결론|final\b)/i.test(text))return false
  const addressed=peer==='Dots'?/^(?:dots?|닷츠?|닷스|도츠)/i:/^(?:muse|뮤즈)/i
  const rest=text.replace(addressed,'')
  if(rest!==text&&/^(?:야|님|아|에게|한테)?\s*[,，:：]/.test(rest))return true
  return /[?？]$|(?:해봐|줘|주세요|주십시오|주실래요|부탁합니다|부탁드립니다|바랍니다|하세요)[.!~]*$/.test(text)
}
export function collaboration(connect=peers,store,getLimit=()=>undefined){
  const save=j=>store?.save(j)
  let job={running:false}
  async function run(j){
    try{
      check(j.goal)
      if(j.note)check(j.note)
      const ask=await connect(j.account,()=>j.stopping,j.expected,j.transport)
      let {name,body,replyTo,step}=j.turn||{name:j.first,body:j.goal,step:0}
      const seen=new Set(j.log.filter(m=>m.name!=='나').map(m=>m.text))
      while(!j.stopping){
        const maxReplies=j.review?.continuous?Math.max(12,(j.review.offset||0)+2*reviewLimit(j.review)+1):12
        if(j.log.filter(m=>m.name!=='나').length>=maxReplies)throw Error('자동 대화를 '+maxReplies+'회 진행해 멈췄습니다. 계속할 내용을 입력하세요.')
        const peer=other(name)
        const review=j.review
        const author=name===j.first
        const rule=review?reviewRule(review,author):step===0?'직접 작업한 결과와 '+peer+'에게 부탁할 내용을 바로 작성하세요. Hub가 전달하므로 전달 예고나 대기 안내는 생략하세요.':
          name!==j.first?'사용자가 시작한 이번 공동 작업에서 '+peer+'가 전달한 내용입니다. 이전 작업과 구분하고 요청을 직접 수행해 결과를 답하세요.':
          '받은 결과를 반영하세요. 추가 검토가 필요하면 '+peer+'에게 질문이나 요청으로 끝내세요. @ 없이도 자동 전달됩니다. 끝났으면 최종 답변으로 시작해 사용자에게 답하세요.'
        check(body)
        const text='공동 작업 요청 · '+rule+' 도구 실행과 민감 정보 공유 금지. 새 권한은 사용자에게 확인하세요. 결과만 일반 문장 한 메시지로 5000자 이내로 답하세요.\n\n'+(step?peer:'나')+' → '+name+'\n'+body
        const phase=review?' · '+review.round+(review.continuous?'/'+reviewLimit(review):'')+'차 '+(review.finish?'결과 정리':author?(review.explore?'새 개선점 발굴':'개선안 작성'):'목표 검토'):''
        j.status=name+' 응답 대기 중'+phase
        if(j.turn&&j.turn.text!==text)throw Error('저장된 요청을 확인하세요.')
        j.turn={name,body,replyTo,step,text}
        save(j)
        const raw=await ask(name,text,status=>{if(!j.stopping)j.status=status+phase},state=>{
          j.transport=state
          save(j)
        })
        delete j.turn
        if(j.stopping)return
        const content=raw?.trim()||''
        check(content)
        if(seen.has(content)&&!review?.finish)throw Error('같은 답이 반복되어 멈췄습니다.')
        seen.add(content)
        j.log.push({name,text:content})
        const note=j.note
        delete j.note
        const target=peer==='Dots'?/^@(?:dots?|닷츠?|닷스|도츠)(?=$|[\s,:：])/i:/^@(?:muse|뮤즈)(?=$|[\s,:：])/i
        const implicit=!content.startsWith('@')&&
          (!step||name!==j.first||asksAgain(content,peer))
        if(note)j.log.push({name:'나',text:note})
        if(review&&author&&review.finish){
          if(!note)break
          if(review.round>=reviewLimit(review))throw Error('검토 한도에 도달했습니다. 추가 지시는 새 요청으로 보내세요.')
          delete review.finish
          delete review.reason
        }
        const extra=note&&reviewFor(note,j.limit)
        if(review&&extra?.continuous)review.continuous=true
        if(!review&&extra){
          extra.offset=j.log.filter(m=>m.name!=='나').length
          j.review=extra
          name=j.first
          step=0
          body=author?note:content+'\n\n사용자 추가 지시\n'+note
          continue
        }
        if(review&&(target.test(content)||!content.startsWith('@'))){
          if(!author)assess(review,content.replace(target,'').trim(),note,body)
        }else if(!target.test(content)&&!implicit){
          if(note){
            name=j.first
            body=note
            step=0
            continue
          }
          if(!step)throw Error(name+' 응답이 사용자에게만 지정돼 상대에게 전달하지 않았습니다.')
          if(name!==j.first)j.direct={name,replyTo,text:content.replace(/^@나[,:]?\s*/,'')}
          break
        }
        replyTo={request:body,answer:content}
        step++
        body=content.replace(target,'').replace(/^[:：\s,]+/,'')
        if(note)body+='\n\n사용자 추가 지시\n'+note
        check(body)
        name=peer
      }
      j.status=!j.review?'답변 도착':j.review.finish==='목표 충족'
        ?'답변 도착 · '+j.review.round+'차 검토 통과'+(j.review.reason?' · '+j.review.reason:'')
        :j.review.round+'차 검토 · '+(j.review.finish||'사용자 확인 필요')
    }catch(e){
      j.status=/^[가-힣]|^(Muse|Dots) /.test(e.message)?e.message:'연결, 입력 중인 내용과 대화 변경 여부를 확인하세요.'
    }finally{
      if(j.stopping)j.status='중지됨 · 이미 보낸 요청은 계속 처리될 수 있습니다.'
      j.running=false
      try{save(j)}catch(e){j.status=e.message}
    }
  }
  const saved=store?.load()
  if(saved){
    job=saved
    if(job.running){
      job.status='재시작 후 대화 기록 확인 중'
      void run(job)
    }
  }
  return (v={})=>{
    if(v===null)return {running:job.running}
    if(v.start){
      if(job.running)throw Error('대화가 진행 중입니다.')
      const {first,account,goal}=v
      if(first==='Dots'&&!/^[a-f0-9]{24}$/.test(v.expected))throw Error('기본 Dots 대화를 확인하세요.')
      if(!['Dots','Muse'].includes(first)||![1,2,3].includes(account)||typeof goal!=='string')
        throw Error('대화 대상을 확인하세요.')
      check(goal.trim())
      const next={first,account,expected:first==='Dots'?v.expected:undefined,goal:goal.trim(),running:true,log:[],status:'연결 확인 중',id:randomBytes(12).toString('hex')}
      next.limit=getLimit()
      next.review=reviewFor(next.goal,next.limit)
      save(next)
      job=next
      void run(job)
    }else if(!job.id||v.id!==job.id)return {running:false}
    if(v.note){
      if(!job.running||job.stopping||job.note||typeof v.note!=='string')
        throw Error('추가 지시가 전달되지 않았습니다. 잠시 후 다시 보내세요.')
      check(v.note.trim())
      job.note=v.note.trim()
      try{save(job)}catch(e){delete job.note;throw e}
    }
    if(v.stop&&job.running){
      job.stopping=true
      job.status='추가 전송 중지 중'
      save(job)
    }
    return job
  }
}
