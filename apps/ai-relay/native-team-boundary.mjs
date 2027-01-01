import assert from 'node:assert/strict'
import {nonce,text} from './native-team-fixture.mjs'

export async function rejectRequests({calls,send,start,key,mode,port}){
  const deny=async(...args)=>{
    const r=await send(...args)
    assert.equal(r.status,403)
    assert(!r.proof&&!r.ticket)
  }
  const n=nonce(),hello={'x-ai-challenge':n}
  for(const value of ['',n.slice(1),'A'.repeat(64),[n,n]])await deny({'x-ai-challenge':value})
  await deny(hello,undefined,undefined,'/health?challenge=1')
  for(const name of ['remote','proxy']){
    const h=await start()
    mode(name)
    await deny(h,text)
    await deny(hello)
    mode('local')
    await deny(h,text)
  }
  for(const extra of [
    {origin:'http://127.0.0.1:'+port},{'sec-fetch-site':'same-origin'},
    {referer:'http://127.0.0.1:'+port+'/'},{'user-agent':'Mozilla/5.0'},
    {cookie:'test'},{authorization:'test'},{host:'localhost:'+port},
    {'x-forwarded-host':'test'},{'x-real-ip':'192.0.2.1'},{'cf-connecting-ip':'192.0.2.1'},
    {'x-hub-relay-role':'full'},{'x-token':key},{'x-ai-ticket':nonce()}
  ]){
    await deny({...hello,...extra})
    await deny({...await start(),...extra},text)
  }
  for(const change of [
    {'x-ai-relay':'0'},{'x-ai-workflow':'0'},{'content-type':'text/plain'},
    {'x-ai-proof':nonce()},{'x-ai-challenge':nonce()},{'x-ai-proof':'A'.repeat(64)}
  ]){
    const h=await start()
    await deny({...h,...change},text)
    await deny(h,text)
  }
  for(const header of ['x-ai-challenge','x-ai-proof','x-ai-relay','x-ai-workflow','content-type']){
    const h=await start()
    delete h[header]
    await deny(h,text)
    await deny({...h,'x-token':key},text)
  }
  for(const action of ['team','state','configure','integrated ']){
    const body=JSON.stringify({action})
    await deny(await start(body),body)
  }
  const h=await start()
  await deny(h,text.trim())
  await deny(h,text)
  await deny(await start(),text,undefined,'/api?other=1')
  const body='{"action":"mission","value":"'+'x'.repeat(60000)+'"}'
  assert.equal((await send(await start(body),body)).status,413)
  assert.deepEqual(calls,[])
}
