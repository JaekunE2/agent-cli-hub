import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {hubDir} from './config.mjs'
const {redactSecrets}=createRequire(import.meta.url)(resolve(hubDir,'ai-delegation.js'))
import {resumePeers as peers} from './peers.mjs'

function check(text){
  if(!text||text.length>5000||redactSecrets(text)!==text||/hub-(dispatch|pickle|read|artifact|schedule)|\[AI Relay /i.test(text))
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
export function collaboration(connect=peers,store){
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
        if(seen.size>=12)throw Error('자동 대화를 12회 진행해 멈췄습니다. 계속할 내용을 입력하세요.')
        const peer=other(name)
        const rule=step===0?'직접 작업한 결과와 '+peer+'에게 부탁할 내용을 바로 작성하세요. Hub가 전달하므로 전달 예고나 대기 안내는 생략하세요.':
          name!==j.first?'사용자가 시작한 이번 공동 작업에서 '+peer+'가 전달한 내용입니다. 이전 작업과 구분하고 요청을 직접 수행해 결과를 답하세요.':
          '받은 결과를 반영하세요. 추가 검토가 필요하면 '+peer+'에게 질문이나 요청으로 끝내세요. @ 없이도 자동 전달됩니다. 끝났으면 최종 답변으로 시작해 사용자에게 답하세요.'
        check(body)
        const text='공동 작업 요청 · '+rule+' 도구 실행과 민감 정보 공유 금지. 새 권한은 사용자에게 확인하세요. 결과만 일반 문장 한 메시지로 5000자 이내로 답하세요.\n\n'+(step?peer:'나')+' → '+name+'\n'+body
        j.status=name+' 응답 대기 중'
        if(j.turn&&j.turn.text!==text)throw Error('저장된 요청을 확인하세요.')
        j.turn={name,body,replyTo,step,text}
        save(j)
        const raw=await ask(name,text,status=>{if(!j.stopping)j.status=status},state=>{
          j.transport=state
          save(j)
        })
        delete j.turn
        if(j.stopping)return
        const content=raw?.trim()||''
        check(content)
        if(seen.has(content))throw Error('같은 답이 반복되어 멈췄습니다.')
        seen.add(content)
        j.log.push({name,text:content})
        const note=j.note
        delete j.note
        const target=peer==='Dots'?/^@(?:dots?|닷츠?|닷스|도츠)(?=$|[\s,:：])/i:/^@(?:muse|뮤즈)(?=$|[\s,:：])/i
        const implicit=!content.startsWith('@')&&
          (!step||name!==j.first||asksAgain(content,peer))
        if(note)j.log.push({name:'나',text:note})
        if(!target.test(content)&&!implicit){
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
      j.status='답변 도착'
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
    if(v.start){
      if(job.running)throw Error('대화가 진행 중입니다.')
      const {first,account,goal}=v
      if(first==='Dots'&&!/^[a-f0-9]{24}$/.test(v.expected))throw Error('기본 Dots 대화를 확인하세요.')
      if(!['Dots','Muse'].includes(first)||![1,2,3].includes(account)||typeof goal!=='string')
        throw Error('대화 대상을 확인하세요.')
      check(goal.trim())
      const next={first,account,expected:first==='Dots'?v.expected:undefined,goal:goal.trim(),running:true,log:[],status:'연결 확인 중',id:randomBytes(12).toString('hex')}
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
