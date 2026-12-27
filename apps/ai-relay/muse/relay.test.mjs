import test from 'node:test'
import assert from 'node:assert/strict'
import {muse} from './muse.mjs'
import {MuseDriver} from './muse-driver.mjs'

test('Muse 일반 답변은 실제로 같은 질문 다음에 기록된 경우에만 채택',async()=>{
  const text='질문'
  const driver={status:async()=>({loggedIn:true}),context:async()=>'current',
    chat:async()=>({reply:'수신 확인'}),
    readChat:async()=>({messages:[{role:'user',text},{role:'assistant',text:'수신 확인'}]})}
  const r=await muse(driver,'chat',{text,context:'current'})
  assert.equal(r.reply,'수신 확인')
})

test('Muse 첨부 카드가 질문 앞에 있어도 원문과 답변을 정확히 대조한다',async()=>{
  const driver={status:async()=>({loggedIn:true}),context:async()=>'after',
    recoveryPair:async()=>({previous:'before',messages:[
      {role:'user',text:'upload.md\nText\n나:\n\n검증 요청'},
      {role:'assistant',text:'확인 완료'}
    ]})}
  const recover=text=>muse(driver,'recover',{text,context:'before'})
  assert.equal((await recover('검증 요청')).reply,'확인 완료')
  assert.equal((await recover('다른 요청')).contextChanged,true)
})

test('협업 전 대화 변경과 미완성 응답 차단',async()=>{
  let sent=0
  const driver={
    status:async()=>({loggedIn:true}),context:async()=>'current',
    chat:async(text,opts)=>{
      await opts.beforeFill()
      sent++
      return {reply:text,settledWhileStreaming:true}
    }
  }
  assert.deepEqual(await muse(driver,'context',{}),{context:'current'})
  await assert.rejects(muse(driver,'chat',{text:'질문',context:'old'}))
  assert.equal(sent,0)
  await assert.rejects(muse(driver,'chat',{text:'질문',context:'current'}))
  assert.equal(sent,1)
})
test('새 대화 확인은 같은 페이지에서 한 번만 유효',async()=>{
  const d=new MuseDriver()
  const p={url:()=>'https://muse.ai/',locator:()=>({count:async()=>0}),
    getByRole:()=>({count:async()=>1,first:()=>({click:async()=>{}})})}
  d.requirePage=async()=>p
  d.gotoApp=d.waitForComposer=d._waitThreadSettled=async()=>{}
  d._isAppOrigin=()=>true
  const flags=[]
  d._waitBaseline=async(_,stats,{allowZero})=>{flags.push(allowZero);throw Error('before typing')}
  await d.newChat()
  for(let i=0;i<2;i++)await assert.rejects(d._runBody('test'),/before typing/)
  await d.newChat()
  p.url=()=>'https://muse.ai/other'
  await assert.rejects(d._runBody('test'),/before typing/)
  assert.deepEqual(flags,[true,false,false])
})

test('늦게 완료된 응답은 현재 요청 원문과 안정된 대화가 확인될 때만 읽는다',async()=>{
  const text='확인',reply='안녕'
  let sends=0
  const driver={
    status:async()=>({loggedIn:true}),context:async()=>'idle',
    chat:async()=>{sends++;return {reply:'일부',settledWhileStreaming:true}},
    readChat:async()=>({messages:[{role:'user',text:'나:\n'+text},{role:'assistant',text:reply}]})
  }
  assert.equal((await muse(driver,'chat',{text,context:'before'})).reply,reply)
  assert.equal(sends,1)
})
test('재시작 후 기록 로딩을 마치고 대화 기준을 잡는다',async()=>{
  let ready=false
  const driver={status:async()=>({loggedIn:true}),prepareContext:async()=>{ready=true},
    context:async()=>ready?'loaded':'empty'}
  assert.deepEqual(await muse(driver,'context',{}),{context:'loaded'})
})
test('이전 기록이 더 로드돼도 동일한 대화는 유지하고 새 발언은 구별한다',async()=>{
  let count=3,text='검토'
  const driver={requirePage:async()=>({url:()=>'/chat'}),_isAppOrigin:()=>true,
    _composerTick:async()=>({text:''}),_readChat:async()=>({threadUrl:'/chat',count,messages:[{role:'assistant',text}]})}
  const current=()=>MuseDriver.prototype.relayContext.call(driver)
  const before=await current()
  count=30
  assert.equal(await current(),before)
  text='다른 발언'
  assert.notEqual(await current(),before)
})
test('재시작한 Muse는 직전 기록과 질문이 모두 맞는 완료 답변만 복구한다',async()=>{
  const pair={previous:'old',messages:[{role:'user',text:'나: 확인'},{role:'assistant',text:'확인 완료'}]}
  const driver={status:async()=>({loggedIn:true}),context:async()=>'new',recoveryPair:async()=>pair}
  const get=()=>muse(driver,'recover',{text:'확인',context:'old'})
  assert.equal((await get()).reply,'확인 완료')
  pair.previous='other'
  assert.equal((await get()).contextChanged,true)
  pair.previous='old'
  pair.messages[0].text='다른 대화'
  assert.equal((await get()).contextChanged,true)
  pair.approval=true
  assert.equal((await get()).needsApproval,true)
})
