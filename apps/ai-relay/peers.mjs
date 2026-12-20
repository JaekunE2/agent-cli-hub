import {setTimeout as delay} from 'node:timers/promises'
import {markdown} from './markdown.mjs'
import {raw} from './assistants.mjs'

export const resumePeers=(account,stopped,expected,state)=>peers(account,stopped,expected,raw,delay,state)

export async function peers(account,stopped,expected,call=raw,pause=delay,state,only){
  const config={account}
  const history=()=>call('dots','history',config)
  let muse,dots
  for(let n=0;!stopped();n++){
    try{
      ;[muse,dots]=await Promise.all([
        only==='Dots'?{}:state?.pending==='Muse'?{context:state.context}:call('muse','context',config),
        only==='Muse'?{messages:[]}:history()
      ])
      break
    }catch(e){
      if(!state||n>=10)throw e
      await pause(2000)
    }
  }
  if(stopped())return
  if(muse.connected===false)throw Error('Muse 실시간 연결을 확인하세요.')
  if(muse.ready===false)throw Error('Muse 로그인이 필요합니다.')
  if(only!=='Dots'&&!muse.context)throw Error('Muse 대화 연결을 확인하세요.')
  if(only!=='Muse'&&!dots.relayKey)throw Error('Dots 연결을 확인하세요.')
  if(expected&&dots.relayKey!==expected)throw Error('Dots 기본 계정과 대화 대상을 다시 확인하세요.')
  if(state&&(state.key!==dots.relayKey||state.context!==muse.context))
    throw Error('재시작 후 계정 또는 대화가 변경됐습니다.')
  let context=muse.context
  const seen=new Set(state?.seen||dots.messages.map(m=>m.id))
  const last=state?.seen.at(-1)
  if(state&&(last&&!dots.messages.some(m=>m.id===last)||
      state.pending!=='Dots'&&dots.messages.some(m=>!seen.has(m.id))))
    throw Error('재시작 후 Dots 대화 기록이 변경됐습니다.')
  async function changes(){
    const next=await history()
    if(dots.relayKey!==next.relayKey||next.messages.some(m=>!m.id))
      throw Error('Dots 계정 또는 대화가 변경됐습니다.')
    return next.messages.filter(m=>!seen.has(m.id))
  }
  return async(name,text,progress=()=>{},persist=()=>{})=>{
    if(state?.pending&&state.pending!==name)throw Error('저장된 전송 대상을 확인하세요.')
    const recovering=!!state?.pending
    const begin=()=>{
      state={key:dots.relayKey,seen:[...seen],context,pending:name}
      persist(state)
    }
    const finish=reply=>{
      Object.assign(state,{seen:[...seen],context,pending:null})
      return reply
    }
    if(name==='Muse'){
      if(stopped())return
      if(!recovering)begin()
      else progress('Muse 기존 답변 확인 중 · 재전송 안 함')
      let r
      const until=Date.now()+240000
      do{
        r=await call('muse',recovering?'recover':'send',{account,context},text).catch(()=>{
          if(recovering)return {pending:true}
          throw Error('Muse 응답 완료 확인 실패 · 다음 전송 중단')
        })
        if(!r.pending)break
        if(Date.now()>=until)throw Error('Muse 기존 전송을 확인하지 못해 재전송하지 않았습니다.')
        await pause(2500)
      }while(!stopped())
      if(stopped())return
      if(r.contextChanged)throw Error('Muse 대화가 변경되어 전송하지 않았습니다.')
      if(r.connected===false)throw Error('Muse 실시간 연결을 확인하세요.')
      if(r.ready===false)throw Error('Muse 로그인이 필요합니다.')
      if(!r.context||!r.reply)throw Error('Muse 대화와 승인 요청을 확인하세요.')
      context=r.context
      return finish(r.reply)
    }
    const expectedText=markdown(text).text
    progress('Dots 대화 확인 중')
    if(!recovering&&(await changes()).length)throw Error('Dots에 다른 메시지가 도착해 전달을 멈췄습니다.')
    if(stopped())return
    if(!recovering){
      progress('Dots 전송 중')
      begin()
      await call('dots','send',{relayKey:dots.relayKey},text).catch(()=>{throw Error('Dots 전송 결과 불명 · 대화 기록을 먼저 확인하세요.')})
    }
    progress('Dots 수신 확인 중')
    const until=Date.now()+240000
    let candidate
    while(!stopped()&&Date.now()<until){
      await pause(1500)
      if(stopped())return
      const batch=await changes()
      const own=batch.filter(m=>m.from==='user')
      if(own.length>1||own.some(m=>m.text.replaceAll('\r\n','\n')!==expectedText.replaceAll('\r\n','\n')))
        throw Error('Dots에서 다른 입력을 감지했습니다.')
      if(own.length)progress('Dots 수신 확인 · 답변 대기 중')
      if(!own.length)continue
      if(batch[0]!==own[0])throw Error('Dots 응답 순서가 달라 전달을 멈췄습니다.')
      const replies=batch.slice(1).filter(m=>m.from==='dot'&&!m.unsolicited)
      if(!replies.length)continue
      if(replies.length!==1)throw Error('Dots 답변을 구분하지 못했습니다.')
      const reply=replies[0]
      if(candidate?.id===reply.id&&candidate.text===reply.text){
        for(const m of batch)seen.add(m.id)
        while(seen.size>80)seen.delete(seen.values().next().value)
        return finish(reply.text)
      }
      candidate={id:reply.id,text:reply.text}
    }
    throw Error('Dots 답변 확인 시간이 지났습니다.')
  }
}
