import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {hubDir} from './config.mjs'
const {redactSecrets}=createRequire(import.meta.url)(resolve(hubDir,'ai-delegation.js'))
import {peers} from './peers.mjs'

function check(text){
  if(!text||text.length>5000||redactSecrets(text)!==text||/hub-(dispatch|pickle|read|artifact|schedule)|\[AI Relay /i.test(text))
    throw Error('빈 내용, 길이 초과, 민감 정보 또는 자동 실행 명령을 확인하세요.')
}
const other=name=>name==='Dots'?'Muse':'Dots'
export function collaboration(connect=peers){
  let job={running:false}
  async function run(j){
    try{
      const ask=await connect(j.account,()=>j.stopping,j.expected)
      let name=j.first,body=j.goal,replyTo
      const seen=new Set()
      while(!j.stopping){
        if(Date.now()-j.ping>60000)throw Error('대화창 연결이 끊겨 멈췄습니다.')
        const peer=other(name)
        const turnId=randomBytes(6).toString('hex')
        const tag='[AI Relay '+turnId+']'
        const rule=!j.log.length?'이번 요청은 @'+peer+'에게 전달할 본문으로 작성하세요. 전송과 수신 확인은 Hub가 처리합니다.':
          name===j.first?'추가 지시나 질문이 필요하면 상대에게 보내세요. 끝났으면 사용자에게 답하세요.':
          '상대에게 답변하거나 질문·지시하세요.'
        const text=tag+' '+rule+' 상대에게 보낼 때는 @'+peer+', 사용자에게만 답할 때는 @나 로 본문을 시작하세요. 도구 실행과 민감 정보 공유 금지. 5000자 이내 한 메시지로 첫 줄은 '+tag+' 마지막 줄은 [/끝]으로 쓰세요.\n\n'+(j.log.at(-1)?.name||'나')+' → '+name+'\n'+body
        j.status=name+' 응답 대기 중'
        const raw=await ask(name,text,tag,status=>{if(!j.stopping)j.status=status})
        if(j.stopping)return
        const reply=raw?.trim()
        if(!reply?.startsWith(tag)||!reply.endsWith('[/끝]'))throw Error(name+' 답변 형식을 확인하세요.')
        const content=reply.slice(tag.length,-4).trim()
        check(content)
        if(seen.has(content))throw Error('같은 답이 반복되어 멈췄습니다.')
        seen.add(content)
        j.log.push({name,text:content})
        if(j.log.length>30)j.log.splice(0,10)
        if(seen.size>50)seen.delete(seen.values().next().value)
        if(j.note){
          body=j.note
          delete j.note
          name=j.first
          j.log.push({name:'나',text:body})
          continue
        }
        const target=peer==='Dots'?/^@(?:dots?|닷츠?|도츠)(?=$|[\s,:：])/i:/^@(?:muse|뮤즈)(?=$|[\s,:：])/i
        // A directed request already identifies both participants. Pass an unaddressed
        // answer back once, then require explicit addressing for any extra turns.
        const implicit=!content.startsWith('@')&&j.log.length<=2
        if(!target.test(content)&&!implicit){
          if(name===j.first&&!j.log.some(entry=>entry.name===peer)){
            j.retryTag=turnId
            throw Error(name+' 답변에 '+peer+' 수신자 표시가 없어 전달하지 않았습니다.')
          }
          if(name!==j.first)j.direct={name,replyTo,text:content.replace(/^@나[,:]?\s*/,'')}
          break
        }
        body=content.replace(target,'').replace(/^[:：\s,]+/,'')
        check(body)
        replyTo=turnId
        name=peer
      }
      j.status='답변 도착'
    }catch(e){
      j.status=/^[가-힣]|^(Muse|Dots) /.test(e.message)?e.message:'연결, 입력 중인 내용과 대화 변경 여부를 확인하세요.'
    }finally{
      if(j.stopping)j.status='중지됨 · 이미 보낸 요청은 계속 처리될 수 있습니다.'
      j.running=false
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
      job={first,account,expected:v.expected,goal:goal.trim(),running:true,log:[],status:'연결 확인 중',ping:Date.now(),id:randomBytes(12).toString('hex')}
      void run(job)
    }else if(!job.id||v.id!==job.id)return {running:false}
    if(v.note){
      if(!job.running||job.stopping||job.note||typeof v.note!=='string')
        throw Error('추가 지시가 전달되지 않았습니다. 잠시 후 다시 보내세요.')
      check(v.note.trim())
      job.note=v.note.trim()
    }
    job.ping=Date.now()
    if(v.stop&&job.running){
      job.stopping=true
      job.status='추가 전송 중지 중'
    }
    return job
  }
}
