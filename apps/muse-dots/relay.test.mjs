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
