'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {setImmediate:tick}=require('node:timers/promises')
const {choose,start}=require('../chat-cooperation')

test('협업 허용 대상과 기본 AI 분리',()=>{
  const config={mode:'auto',allowedAgents:['agy','codex','claude']}
  assert.deepEqual(choose('parallel','codex',config),['agy','claude'])
  assert.deepEqual(choose('codex','codex',config),[])
  assert.deepEqual(choose('auto','agy',config),['codex'])
  assert.deepEqual(choose('auto','agy',{...config,mode:'off'}),[])
  assert.deepEqual(choose('parallel','agy',{...config,allowedAgents:['claude']}),[])
})

test('느린 검토 및 개별 실패는 본 작업을 차단하지 않고 자동 재전송하지 않음',async()=>{
  const term={id:'5',agent:'codex'}
  const hub={termSessionId:()=>'',aiDelegation:{getConfig:()=>({mode:'auto',allowedAgents:['agy','claude']})}}
  const calls=[],failed=[]
  let release
  const wait=new Promise(resolve=>{release=resolve})
  const request={hub,term,mode:'parallel',text:'질문',save:e=>failed.push(e),post:async(url,options)=>{
    assert.match(url,/sidechat$/)
    const body=JSON.parse(options.body)
    calls.push(body)
    if(body.agent==='agy')throw Error('offline')
    await wait
    return {ok:true,json:async()=>({ok:true})}
  }}
  assert.equal(start(request),'')
  assert.equal(calls.length,0)
  await tick()
  assert.match(start(request),/진행 중/)
  assert.equal(failed.length,1)
  assert.equal(failed[0].agent,'agy')
  release()
  await tick()
  assert.equal(calls.length,2)
  assert(calls.every(c=>c.caller==='ai'&&c.cooperation))
  assert.equal(calls[0].compareId,calls[1].compareId)
})
