'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createSessionRoutes}=require('../routes-sessions')
test('보조 작업 전용 취소와 재시작 기록, 세션 교체 방지',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-coop-'))
  t.after(()=>fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100}))
  const term={id:'1',startedAt:10,exited:null}
  let args
  const hub={
    baseDir:root,claudeDir:root,config:{},terms:new Map([['1',term]]),
    index:{get:()=>null,docs:new Map()},projects:{hidden:()=>new Set()},
    validSessionId:()=>false,termSessionId:()=>'',cliModelEffortArgs:()=>[],stripAnsi:s=>s,
    aiDelegation:{getConfig:()=>({}),evaluatePolicy:()=>({ok:true}),recordCall(){}},
    codexLaunch:a=>{args=a;return {cmd:process.execPath,args:['-e','setTimeout(()=>{},3000)']}}
  }
  const routes=createSessionRoutes(hub,null,assert.fail)
  async function run(path,payload){
    const url=new URL(path,'http://localhost')
    let result
    await routes.handleSessionRoutes(url.pathname,url,{method:payload?'POST':'GET'},{},
      async()=>payload,(_,code,value)=>{result={code,...value}},()=>true)
    return result
  }
  const base='/api/transcript/sidechat'
  const data={agent:'codex',cooperation:true,termId:'1',callId:'dc-coop-x',question:'test',cwd:root,expectedStartedAt:10}
  assert.equal((await run(base,{...data,expectedStartedAt:9})).code,409)
  const pending=run(base,data)
  for(let i=0;i<100&&!args;i++)await new Promise(r=>setTimeout(r,20))
  assert(args.includes('read-only')&&args.includes('--ephemeral'))
  const history=async()=>(await run('/api/transcript/direct-calls?termId=1')).directCalls[0]
  const row=await history()
  assert(row.cooperation)
  const job=hub._sidechatJobs.get(row.jobId)
  hub._sidechatJobs.clear()
  assert.match((await history()).error,/재시작/)
  hub._sidechatJobs.set(row.jobId,job)
  await run(base+'/cancel',{jobId:row.jobId})
  await pending
  assert.equal((await history()).cancelled,true)
  assert.equal(term.exited,null)
})
