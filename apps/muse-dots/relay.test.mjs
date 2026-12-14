import test from 'node:test'
import assert from 'node:assert/strict'
import {muse} from './muse.mjs'
import {MuseDriver} from './muse-driver.mjs'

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

test('늦게 완료된 응답은 현재 요청의 태그와 안정된 대화가 확인될 때만 읽는다',async()=>{
  const tag='[AI Relay abcdef123456]',text=tag+' 확인',reply=tag+'\n@Dots 안녕\n[/끝]'
  let sends=0
  const driver={
    status:async()=>({loggedIn:true}),context:async()=>'idle',
    chat:async()=>{sends++;return {reply:'일부',settledWhileStreaming:true}},
    readChat:async()=>({messages:[{role:'user',text:'나:\n'+text},{role:'assistant',text:reply}]})
  }
  assert.equal((await muse(driver,'chat',{text,context:'before'})).reply,reply)
  assert.equal(sends,1)
})
