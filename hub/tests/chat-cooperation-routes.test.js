'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createSessionRoutes}=require('../routes-sessions')
const {spawnCli}=require('../project-plan')

test('AGY 협업은 완전한 성공 응답만 먼저 전달하고 종료 시점을 따로 알린다',async()=>{
  const run=(status,agyJson=true)=>spawnCli(process.execPath,['-e',`
    const data=JSON.stringify({status:'${status}',conversation_id:'probe',response:'한글'})
    const bytes=Buffer.from(data)
    const i=bytes.indexOf(Buffer.from('한'))+1
    process.stdout.write(bytes.subarray(0,i))
    setTimeout(()=>process.stdout.write(bytes.subarray(i)),15)
    setTimeout(()=>process.exitCode='${status}'==='SUCCESS'?0:1,100)
  `],{agyJson})
  const result=await run('SUCCESS')
  assert.equal(JSON.parse(result.stdout).response,'한글')
  assert(result.closed instanceof Promise)
  assert.equal(await result.closed,0)
  assert.equal((await run('SUCCESS',false)).closed,undefined)
  await assert.rejects(run('ERROR'))
})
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
  assert.equal(term.meta?.queuedChat,undefined)
  hub.codexLaunch=()=>({cmd:process.execPath,args:['-e','process.stdin.resume();console.log("independent result")']})
  hub.agentOf=()=>'agy'
  hub.ptyPost=async()=>({ok:true})
  const retry={...data,callId:'dc-coop-retry',reviewWithMain:true}
  const done=await run(base,retry)
  assert.equal(done.mainReview,'queued')
  assert.equal(term.meta.queuedChat[0].review.agent,'agy')
  assert.match(term.meta.queuedChat[0].text,/independent result/)
  assert.equal((await run(base,retry)).code,409)
  assert.equal(term.meta.queuedChat.length,1)
  const entries=(await run('/api/transcript/direct-calls?termId=1')).directCalls
  assert.equal(entries.find(e=>e.id===retry.callId).mainReview,'queued')

  let ack
  const endpoint=new URL(base,'http://localhost')
  const work=routes.handleSessionRoutes(base,endpoint,{method:'POST'}, {},
    async()=>({...data,callId:'dc-coop-remote',transport:'socket',stream:true}),
    (_,code,value)=>{assert(!ack);ack={code,...value}},()=>true)
  for(let i=0;i<100&&!ack;i++)await new Promise(r=>setTimeout(r,5))
  assert.equal(ack.code,202)
  assert.equal(ack.transport,'socket')
  await work
  const completed=await run(base+'/status?jobId='+ack.jobId)
  assert.equal(completed.status,'done')
  assert.match(completed.reply,/independent result/)
  assert.equal(term.meta.queuedChat.length,1)
})

test('협업은 내부 인증으로만 요청하고 세션 및 AI 정책 검사를 유지한다',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-coop-auth-'))
  t.after(()=>fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100}))
  const term={id:'5',agent:'codex',startedAt:11,exited:null}
  const hub={
    token:require('node:crypto').randomUUID(),port:7777,baseDir:root,claudeDir:root,
    config:{},terms:new Map([['5',term]]),termSessionId:()=>'',
    index:{get:()=>null},projects:{hidden:()=>new Set()},
    aiDelegation:{getConfig:()=>({mode:'auto',allowedAgents:['agy']}),
      evaluatePolicy:()=>({ok:false,error:'policy denied'})}
  }
  const routes=createSessionRoutes(hub,null,assert.fail)
  const run=async(url,req)=>{
    let result
    await routes.handleSessionRoutes(url.pathname,url,req,{},async()=>JSON.parse(req.body),
      (_,code,data)=>{result={code,...data}},r=>r.headers['x-token']===hub.token)
    return result
  }
  const url=new URL('http://127.0.0.1:7777/api/transcript/sidechat')
  assert.equal((await run(url,{headers:{}})).code,401)
  for(const token of ['', 'relay-session','quick-session']){
    const saved=[],calls=[]
    const note=require('../chat-cooperation').start({hub,term,mode:'agy',text:'test',token,port:1,
      save:item=>saved.push(item),post:async(target,req)=>{
        calls.push([target,req.redirect])
        const result=await run(new URL(target),req)
        return {ok:false,json:async()=>result}
      }})
    assert.equal(note,'')
    await new Promise(resolve=>setImmediate(resolve))
    assert.deepEqual(calls,[[url.href,'error']])
    assert.equal(saved[0].error,'policy denied')
  }
})
