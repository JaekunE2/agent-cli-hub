import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {integrated} from './integrated.mjs'
import {peers} from './peers.mjs'
import {setImmediate as tick} from 'node:timers/promises'

const plan={op:'start',goal:'작업 사례',account:1,roles:{조사:'Dots',작성:'codex',중간:'Muse',최종:'claude'}}
function mock(t,ask){
  const root=mkdtempSync(join(tmpdir(),'relay-flow-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return ()=>integrated(root,()=>false,()=>ask)
}
test('3회 토의는 직전 반론을 반영하고 마지막에 한 번만 정리한다',async t=>{
  const calls=[]
  const open=mock(t,async(by,text)=>{
    calls.push({by,text})
    if(calls.length===5)throw Error('연결 실패')
    return '의견'+calls.length+'가'.repeat(800)
  })
  const flow=open()
  const input={op:'start',mode:'discussion',members:['Dots','agy','Muse','Pickle'],goal:'가'.repeat(900),account:1}
  for(const rounds of [0,7,1.5,'2',null])assert.throws(()=>flow({...input,rounds}))
  const {id}=flow({...input,rounds:3})
  await tick()
  assert.equal(flow().status,'확인 필요')
  const again=open()
  assert.throws(()=>again({op:'resume',id,by:'Muse'}))
  again({op:'resume',id,by:'claude'})
  await tick()
  assert.equal(again().status,'토의 완료')
  assert.deepEqual(again().steps.map(s=>s.by),[...input.members,...Array(2).fill(['claude','agy','Muse','Pickle']).flat(),'claude'])
  assert.equal(calls.length,14)
  assert.match(calls[5].text,/반론 검토.*반례/)
  assert.match(calls[9].text,/대안 비교.*위험/)
  assert.match(calls[9].text,/의견9/)
  assert.equal(calls.filter(c=>c.text.startsWith('토의 정리')).length,1)
  again({op:'follow',id,after:13,question:'나'.repeat(500),account:1,members:input.members,rounds:6})
  await tick()
  assert.equal(again().status,'토의 완료')
  assert.equal(again().steps.length,38)
  assert.match(calls[26].text,/4차 · 위험 검토/)
  assert.match(calls[30].text,/5차 · 실행 계획/)
  assert.match(calls[34].text,/6차 · 최종 검증/)
  assert.match(calls.at(-1).text,/토의 정리[\s\S]*의견15[\s\S]*의견38/)
  assert.ok(calls.every(c=>c.text.length<=6000))
})
test('기능 토의는 서로의 의견을 전달하고 같은 기록에서 후속 질문을 받는다',async t=>{
  const calls=[]
  const open=mock(t,async(by,text)=>{
    calls.push({by,text})
    return '답변 '+calls.length
  })
  const flow=open()
  const input={op:'start',mode:'discussion',members:['agy','Dots'],goal:'기능 전반',account:1}
  for(const members of [[],['agy'],['agy','agy'],['agy','other'],['agy','Dots','Muse','Pickle','codex']])
    assert.throws(()=>flow({...input,members}))
  const {id}=flow(input)
  await tick()
  assert.deepEqual(calls.map(c=>c.by),['agy','Dots','agy'])
  assert.match(calls[1].text,/답변 1/)
  assert.match(calls[2].text,/답변 2/)
  assert.equal(flow().status,'토의 완료')
  const restored=open()
  const follow={op:'follow',id,after:3,question:'모바일은?',members:['Muse','Dots'],account:2}
  assert.throws(()=>restored({...follow,members:[]}))
  assert.throws(()=>restored({...follow,members:undefined}))
  assert.throws(()=>restored({...follow,question:'hub-dispatch'}))
  restored(follow)
  await tick()
  assert.equal(restored().id,id)
  assert.equal(restored().steps.length,6)
  assert.deepEqual(calls.slice(3).map(c=>c.by),['Muse','Dots','Muse'])
  assert.equal(restored().account,2)
  assert.match(calls[3].text,/답변 3/)
  assert.match(calls[5].text,/모바일은/)
  assert.throws(()=>restored(follow))
})
test('비서 협업은 복사 없이 답변을 다음 단계로 전달',async t=>{
  const calls=[]
  const flow=mock(t,async(name,text)=>{
    calls.push(name)
    if(name==='duet'&&calls.length===2)assert.match(text,/조사 결과/)
    return text.startsWith('G')?'목표 충족\n검토 완료':'조사 결과'
  })()
  flow({...plan,roles:{조사:'bird',작성:'duet',중간:'grok',최종:'bird'}})
  await tick()
  assert.deepEqual(calls,['bird','duet','grok','duet','bird'])
  assert.equal(flow().status,'승인 대기')
})
const respond=async(_,s)=>s.startsWith('G')?'목표 충족\n근거 있음':'결과'
test('병렬 분석, 검수와 보완 이후 명시적으로 완료',async t=>{
  const calls=[]
  let review=0
  const flow=mock(t,async(name,s)=>{
    calls.push(s)
    if(s.startsWith('G2')&&!review++)return '보완 필요\n예시 추가'
    return respond(name,s)
  })()
  const {id}=flow({...plan,parallel:true})
  assert.equal(calls.length,2)
  assert.throws(()=>flow({...plan,id}))
  await tick()
  assert.equal(flow().status,'승인 대기')
  assert.equal(calls.length,8)
  assert.match(calls[6],/예시 추가/)
  assert.equal(flow({op:'approve',id}).status,'완료')
})
test('중지와 재시작은 미확인 요청을 자동 재전송하지 않음',async t=>{
  let sent=0
  const create=mock(t,async()=>{sent++;return '초안'})
  const flow=create(),{id}=flow(plan)
  const recovered=create()
  assert.equal(recovered().status,'확인 필요')
  flow({op:'stop',id})
  await tick()
  assert.equal(sent,1)
  assert.equal(flow().status,'중지')
})
test('실패한 담당 변경과 일시정지 후 이어서 실행',async t=>{
  const calls=[]
  const flow=mock(t,async(name,s)=>{
    calls.push(name)
    if(name==='Dots')throw Error('연결 실패')
    return respond(name,s)
  })()
  const {id}=flow(plan)
  await tick()
  assert.equal(flow().status,'확인 필요')
  flow({id,op:'resume',by:'agy'})
  flow({id,op:'pause'})
  await tick()
  assert.equal(flow().status,'일시정지')
  flow({id,op:'resume'})
  await tick()
  assert.equal(flow().status,'승인 대기')
  assert.deepEqual(calls,['Dots','agy','codex','Muse','codex','claude'])
})
test('단일 연결 사용 시 선택하지 않은 비서의 로그인 불필요',async()=>{
  for(const name of ['Dots','Muse']){
    const ask=await peers(1,()=>false,null,async who=>{
      assert.equal(who,name.toLowerCase())
      return who==='dots'?{relayKey:'key',messages:[]}:{context:'test'}
    },null,null,name)
    assert.equal(typeof ask,'function')
  }
})
test('근거 없는 판정, 자동 명령, 민감 키와 무한 수정 차단',async t=>{
  const flow=mock(t,async(n,s)=>s.startsWith('G')?'목표 충족':'초안')()
  for(const goal of ['hub-dispatch','password=fixture-not-secret',''])assert.throws(()=>flow({...plan,goal}))
  flow(plan)
  await tick()
  assert.equal(flow().status,'확인 필요')
  const blocked=mock(t,async(n,s)=>s.startsWith('G')?'보완 필요\n오류':'초안')()
  blocked(plan)
  await tick()
  assert.equal(blocked().status,'보완 필요')
  assert.equal(blocked().steps.length,7)
  assert.throws(()=>blocked({op:'approve',id:blocked().id}))
})
