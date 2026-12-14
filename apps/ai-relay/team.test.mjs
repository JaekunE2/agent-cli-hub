import test from 'node:test'
import assert from 'node:assert/strict'
import {collaboration} from './team.mjs'
import {peers} from './peers.mjs'
import {setImmediate as tick} from 'node:timers/promises'

const start={start:true,first:'Muse',account:2,goal:'성능 검토'}
test('수신자 표기 없이도 지정한 비서와 한 번 왕복하고 멈춘다',async()=>{
  for(const first of ['Dots','Muse']){
    const calls=[]
    const peer=first==='Dots'?'Muse':'Dots'
    const team=collaboration(async()=>async(name,text)=>{
      assert.doesNotMatch(text,/AI Relay|\[\/끝\]|번호/)
      if(calls.length===1)assert.ok(text.includes('사용자가 시작한 이번 공동 작업'))
      calls.push([name,text.split('\n').at(-1)])
      return ['검토안 전달','수신 확인','최종 답변'][calls.length-1]
    })
    const j=team({...start,first,expected:'a'.repeat(24)})
    await tick()
    assert.equal(j.status,'답변 도착')
    assert.deepEqual(calls,[[first,start.goal],[peer,'검토안 전달'],[first,'수신 확인']])
  }
})
test('화면 조회가 없어도 작업을 마치며 반복되는 추가 지시를 제한한다',async()=>{
  let calls=0
  const team=collaboration(async()=>async name=>{
    calls++
    return '@'+(name==='Muse'?'Dots':'Muse')+' 다음 작업 '+calls
  })
  const j=team(start)
  await tick()
  assert.equal(j.running,false)
  assert.equal(calls,12)
  assert.match(j.status,/12회/)
})

test('양쪽 대화에서 후속 지시가 이어지고 사용자에게 답하면 종료',async()=>{
  for(const first of ['Muse','Dots']){
    const peer=first==='Muse'?'Dots':'Muse'
    const names=[]
    const team=collaboration(async account=>(name,text,tag)=>{
      assert.equal(account,2)
      const n=names.length
      names.push(name)
      if(n)assert.ok(text.endsWith('발언 '+n))
      return '@'+(n===8?'나':name===first?peer:first)+' 발언 '+(n+1)
    })
    const job=team({...start,first,expected:'a'.repeat(24)})
    assert.throws(()=>team(start))
    await tick()
    assert.equal(job.status,'답변 도착')
    assert.deepEqual(names,[first,peer,first,peer,first,peer,first,peer,first])
  }
})
test('중지, 잘못된 답변, 외부 명령, 승인 오류는 재전송하지 않음',async()=>{
  for(const mode of ['stop','invalid','command','approval']){
    let calls=0
    const team=collaboration(async()=>async(name,text)=>{
      calls++
      if(mode==='stop')team({id:job.id,stop:true})
      if(mode==='approval')throw Error()
      if(mode==='invalid')return '[AI Relay 123abc123abc] 과거 답변'
      return 'hub-read'
    })
    const job=team(start)
    await tick()
    assert.equal(calls,1)
    assert.equal(job.running,false)
    assert.deepEqual(job.log,[])
  }
})
test('대화 도중 추가 지시와 반복 차단',async()=>{
  const team=collaboration(async()=>async()=>'@Dots 확인')
  const job=team(start)
  team({id:job.id,note:'계속'})
  await tick()
  assert.equal(job.log.at(-1).text,'계속')
  assert.match(job.status,/반복/)
  assert.equal(team({id:'stale'}).log,undefined)
})
test('Dots 계정과 사용자 개입 확인, 과거 답변 제외',async()=>{
  for(const mode of ['ok','changed','input']){
    let relayKey='A'
    const messages=[{from:'dot',id:'1',text:'과거'}]
    const ask=await peers(1,()=>false,'A',async(name,action,c,text)=>{
      if(name==='muse')return {context:'m'}
      if(action==='history')return {messages,relayKey}
      assert.equal(c.relayKey,'A')
      if(mode==='changed')relayKey='B'
      messages.push({id:'2',from:'user',text:mode==='input'?'다른 질문':text},
        {id:'clock',from:'dot',unsolicited:true,text:'예약 알림'},
        {id:'3',from:'dot',text:'검토 완료'})
    },async()=>{})
    const r=ask('Dots','질문')
    if(mode==='ok')assert.equal(await r,'검토 완료')
    else await assert.rejects(r)
  }
})

test('Muse에서 닷으로 한 번 전달하며 닷 대화에 실제로 추가된 뒤 수신으로 표시한다',async()=>{
  const messages=[],status=[]
  let sent=0
  const team=collaboration(async(account,stop,key)=>{
    const ask=await peers(account,stop,key,async(name,action,c,text)=>{
      if(action==='history')return {messages,relayKey:'K'}
      if(action==='context')return {context:'C'}
      if(name==='muse')return {context:'D',reply:'@Dots 안녕이라고 인사해 줘'}
      sent++
      messages.push({id:'1',from:'user',text},{id:'2',from:'dot',text:'@나 안녕'})
    },tick)
    return (name,text,progress)=>ask(name,text,s=>{status.push(s);progress(s)})
  })
  const job=team({...start,goal:'@Dots 인사해 줘'})
  for(let i=0;i<7&&job.running;i++)await tick()
  assert.equal(sent,1)
  assert.equal(job.direct.name,'Dots')
  assert.deepEqual(job.direct.replyTo,{request:'@Dots 인사해 줘',answer:'@Dots 안녕이라고 인사해 줘'})
  assert.equal(status.at(-1),'Dots 수신 확인 · 답변 대기 중')
})
test('양방향으로 태그 없이 재검토하고 중간 지시와 상대 답변을 모두 유지한다',async()=>{
  for(const first of ['Dots','Muse']){
    const peer=first==='Dots'?'Muse':'Dots'
    const calls=[]
    const team=collaboration(async()=>async(name,text)=>{
      calls.push([name,text])
      if(calls.length===2)team({id:j.id,note:'비용도 검토'})
      return ['초안','추가할 부분','비용을 다시 확인해 주세요.','비용 확인','최종 답변입니다.'][calls.length-1]
    })
    const j=team({...start,first,expected:'a'.repeat(24)})
    await tick()
    assert.equal(j.status,'답변 도착')
    assert.deepEqual(calls.map(c=>c[0]),[first,peer,first,peer,first])
    assert.match(calls[2][1],/추가할 부분\n\n사용자 추가 지시\n비용도 검토$/)
    assert.ok(calls[4][1].endsWith('비용 확인'))
  }
})
