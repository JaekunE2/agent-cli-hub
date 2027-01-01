import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
import {fixture,common,nonce,text} from './native-team-fixture.mjs'
import {rejectRequests} from './native-team-boundary.mjs'

test('AI Relay local application authentication',async t=>{
  const f=await fixture(t)
  const {send,start,other,calls,port,key,mac,mode}=f
  const status=async(expected,...args)=>assert.equal((await send(...args)).status,expected)
  await t.test('preserves existing health, local token, scoped token, proxy and remote routes',async()=>{
    const health=await send()
    assert(health.status===200&&health.data.id==='ai-relay'&&!health.proof&&!health.ticket)
    await status(200,common,'{"action":"team"}')
    await status(403,common,text)
    await status(403,{...common,'x-token':nonce()},text)
    await status(200,{...common,'x-token':key,origin:'http://127.0.0.1:'+port},text)
    await status(200,{...common,'x-token':mac('integrated-team-v1')},text)
    mode('proxy')
    await status(200,{...common,'x-token':key},text)
    mode('remote')
    await status(403,{...common,'x-token':key},text)
    await status(200,common,'{"action":"state"}')
    mode('local')
    assert.deepEqual(calls.splice(0),['team','integrated','integrated','integrated','state'])
  })
  await t.test('only the same socket and exact body are accepted once',async()=>{
    for(const body of [text,'{"action":"mission"}','{"action":"direct","value":{"name":"duet","op":"state"}}']){
      const h=await start(body)
      await status(403,h,body,other)
      const result=await send(h,body)
      assert(result.reused&&result.status===200&&!result.ticket&&!result.proof)
      if(body.includes('duet'))assert.deepEqual(result.data.messages,[])
      await status(403,h,body)
    }
    assert.deepEqual(calls.splice(0),['integrated','mission'])
  })
  await t.test('renewing a client nonce never revives an earlier signature',async()=>{
    const n=nonce(),old=await start(text,n)
    await status(200,old,text)
    for(const agent of [other,undefined]){
      const fresh=await start(text,n,agent)
      assert(fresh['x-ai-proof']!==old['x-ai-proof'])
      await status(403,old,text,agent)
      await status(403,fresh,text,agent)
    }
    assert.deepEqual(calls.splice(0),['integrated'])
  })
  await t.test('denies malformed or unauthorized requests',()=>rejectRequests(f))
  await t.test('expires while the same socket is still alive',async()=>{
    const h=await start()
    await sleep(5100)
    const expired=await send(h,text)
    assert(expired.reused)
    assert.equal(expired.status,403)
    assert.deepEqual(calls,[])
  })
})
