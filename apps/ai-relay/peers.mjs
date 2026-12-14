import {setTimeout as delay} from 'node:timers/promises'
import {raw} from './assistants.mjs'

export async function peers(account,stopped,expected,call=raw,pause=delay){
  const config={account}
  const history=()=>call('dots','history',config)
  const [muse,dots]=await Promise.all([call('muse','context',config),history()])
  if(muse.connected===false)throw Error('Muse 실시간 연결을 확인하세요.')
  if(muse.ready===false)throw Error('Muse 로그인이 필요합니다.')
  if(!muse.context)throw Error('Muse 대화 연결을 확인하세요.')
  if(!dots.relayKey)throw Error('Dots 연결을 확인하세요.')
  if(expected&&dots.relayKey!==expected)throw Error('Dots 기본 계정과 대화 대상을 다시 확인하세요.')
  let context=muse.context
  const seen=new Set(dots.messages.map(m=>m.id))
  async function changes(){
    const next=await history()
    if(dots.relayKey!==next.relayKey||next.messages.some(m=>!m.id))
      throw Error('Dots 계정 또는 대화가 변경됐습니다.')
    return next.messages.filter(m=>!seen.has(m.id))
  }
  return async(name,text,tag,progress=()=>{})=>{
    if(name==='Muse'){
      if(stopped())return
      const r=await call('muse','send',{account,context},text).catch(()=>{throw Error('Muse 응답 완료 확인 실패 · 다음 전송 중단')})
      if(r.connected===false)throw Error('Muse 실시간 연결을 확인하세요.')
      if(r.ready===false)throw Error('Muse 로그인이 필요합니다.')
      if(!r.context||!r.reply)throw Error('Muse 대화와 승인 요청을 확인하세요.')
      context=r.context
      return r.reply
    }
    progress('Dots 대화 확인 중')
    if((await changes()).length)throw Error('Dots에 다른 메시지가 도착해 전달을 멈췄습니다.')
    if(stopped())return
    progress('Dots 전송 중')
    await call('dots','send',{relayKey:dots.relayKey},text).catch(()=>{throw Error('Dots 전송 결과 불명 · 대화 기록을 먼저 확인하세요.')})
    progress('Dots 수신 확인 중')
    const until=Date.now()+240000
    while(!stopped()&&Date.now()<until){
      await pause(1500)
      if(stopped())return
      const batch=await changes()
      const own=batch.filter(m=>m.from==='user')
      if(own.length>1||own.some(m=>m.text.replaceAll('\r\n','\n')!==text.replaceAll('\r\n','\n')))
        throw Error('Dots에서 다른 입력을 감지했습니다.')
      if(own.length)progress('Dots 수신 확인 · 답변 대기 중')
      const replies=batch.filter(m=>m.from==='dot'&&m.text.includes(tag))
      if(own.length&&replies.length===1&&replies[0].text.trim().endsWith('[/끝]')){
        for(const m of batch)seen.add(m.id)
        while(seen.size>80)seen.delete(seen.values().next().value)
        return replies[0].text
      }
      if(replies.length>1)throw Error('Dots 답변을 구분하지 못했습니다.')
    }
    throw Error('Dots 답변 확인 시간이 지났습니다.')
  }
}
