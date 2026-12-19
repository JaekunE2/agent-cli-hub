import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setImmediate as tick} from 'node:timers/promises'
import {checkpoint,saveWithRetry} from './checkpoint.mjs'
import {collaboration} from './team.mjs'
import {peers} from './peers.mjs'

test('닷과 Muse 전송 뒤 각각 재시작해도 한 번씩만 보내고 지시를 유지한다',async t=>{
  const root=mkdtempSync(join(tmpdir(),'relay-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const store=checkpoint(root),messages=[],sent=[],key='a'.repeat(24)
  let context='1'
  const call=async(name,action,c,text)=>{
    if(action==='context')return {context}
    if(action==='history')return {relayKey:key,messages}
    if(action==='recover'){
      assert.equal(text,sent[1])
      context='2'
      return {context,reply:'보완안'}
    }
    sent.push(text)
    if(name==='dots'){
      messages.push({id:String(messages.length),from:'user',text},
        {id:String(messages.length+1),from:'dot',text:sent.length===1?'초안':'최종 답변'})
      if(sent.length===3)return {}
    }
    return new Promise(()=>{})
  }
  const restart=()=>collaboration((a,b,c,s)=>peers(a,b,c,call,tick,s),store)
  const first=restart()
  const {id}=first({start:true,first:'Dots',expected:key,account:1,goal:'공모전'})
  await tick()
  first({id,note:'비용도'})
  assert.equal(store.load().transport.pending,'Dots')
  restart()
  for(let i=0;i<6;i++)await tick()
  assert.equal(store.load().transport.pending,'Muse')
  assert.ok(sent[1].endsWith('비용도'))
  const last=restart()
  for(let i=0;i<6;i++)await tick()
  assert.equal(last({id}).status,'답변 도착')
  assert.ok(sent[2].endsWith('보완안'))
  assert.equal(restart()({id}).running,false)
  assert.equal(store.load().goal,undefined)
  assert.equal(sent.length,3)
})

test('중지하면 복구 대기열에서 즉시 제외',async()=>{
  let data
  const build=()=>collaboration(async()=>new Promise(()=>{}),{
    save:j=>{data=structuredClone({...j,running:!j.stopping})},load:()=>data})
  const team=build()
  const {id}=team({start:true,first:'Muse',account:1,goal:'확인'})
  team({id,stop:true})
  assert.equal(build()({id}).running,false)
})
test('연결 확인 중 재시작하면 저장한 최초 지시를 한 번 실행한다',async()=>{
  let data
  const store={save:j=>{data=structuredClone(j)},load:()=>data}
  const first=collaboration(async()=>new Promise(()=>{}),store)
  const {id}=first({start:true,first:'Muse',account:1,goal:'검토'})
  assert.equal(data.goal,'검토')
  const calls=[]
  const next=collaboration(async()=>async(name,text)=>{
    calls.push(name)
    return calls.length===1?'질문':'@나 확인'
  },store)
  await tick()
  assert.equal(next({id}).status,'답변 도착')
  assert.deepEqual(calls,['Muse','Dots'])
})
test('일시적인 파일 잠금만 재시도하고 영구 실패 시 전송하지 않는다',async()=>{
  let attempts=0
  const fail=code=>{throw Object.assign(Error(),{code})}
  saveWithRetry(()=>{if(++attempts<3)fail('EPERM')})
  assert.equal(attempts,3)
  attempts=0
  assert.throws(()=>saveWithRetry(()=>{attempts++;fail('ENOSPC')}))
  assert.equal(attempts,1)
  let calls=0
  const team=collaboration(async()=>{calls++},{load:()=>null,save:()=>saveWithRetry(()=>fail('EBUSY'))})
  assert.throws(()=>team({start:true,first:'Muse',account:1,goal:'검산'}))
  assert.equal(calls,0)
})
