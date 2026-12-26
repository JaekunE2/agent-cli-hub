'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createSessionRoutes}=require('../routes-sessions');
require('./subagent-view-fixture')(async p=>{
  const tmp=fs.realpathSync(os.tmpdir());
  const root=fs.mkdtempSync(path.join(tmp,'sub-detail-'));
  const sessionId='session-a',file=path.join(root,sessionId+'.jsonl');
  const dir=path.join(root,sessionId,'subagents');
  const child=path.join(dir,'agent-child.jsonl');
  fs.mkdirSync(dir,{recursive:true});
  const row=(id,text)=>JSON.stringify({type:'assistant',message:{content:[{type:'tool_use',name:'Read',id,input:{prompt:text}}]}})+'\n';
  fs.writeFileSync(file,row('a','see').replace('"Read"','"Agent"'));
  fs.writeFileSync(child,'{"type":"user","message":{"content":"see"}}\n'+
    Array.from({length:100},(_,i)=>row('t'+i,'x'.repeat(3000))).join(''));
  const term={id:'1',startedAt:101,sessionId,meta:{},exited:null,status:'busy'};
  const hub={config:{},index:new Map([[sessionId,{file,agent:'claude'}]]),terms:new Map([['1',term]]),
    projects:{hidden:()=>new Set()},termSessionId:t=>t.sessionId,agentOf:()=> 'claude',validSessionId:()=>true};
  const {handleSessionRoutes}=createSessionRoutes(hub);

  try {
    const sizes=[];
    await p.route('**/api/session/subagent-detail?*',async route=>{
      const url=new URL(route.request().url());
      let status,json;
      await handleSessionRoutes(url.pathname,url,{method:'GET'},{},null,(_,code,data)=>{status=code;json=data},()=>true);
      sizes.push(Buffer.byteLength(JSON.stringify(json)));
      await route.fulfill({status,json});
    });
    await p.evaluate(()=>openSubagentViewerModal(new URLSearchParams({termId:'1',expectedStartedAt:101}),{id:'a',name:'Reviewer'}));
    const d=p.locator('dialog.ts-subagent-viewer');
    await d.locator('li').last().waitFor();
    const next=()=>p.evaluate(()=>document.querySelector('dialog.ts-subagent-viewer').dispatchEvent(new Event('hook-event')));
    const update=p.waitForResponse(r=>r.url().includes('subagent-detail'));
    await next();await update;
    fs.appendFileSync(child,row('t100','added'));
    await next();
    await d.locator('li').first().getByText(/added/).waitFor();
    assert.equal(await d.locator('li').count(),100);
    term.startedAt++;
    await next();
    await d.locator('[data-ts-status]').filter({hasText:/세션 상태가 변경/}).waitFor();
    assert.ok(sizes[0]>300000&&sizes[1]<100&&sizes[2]<1000);
    console.log('PASS UI + real route',sizes);
  }finally{
    assert.equal(path.dirname(fs.realpathSync(root)),tmp);
    fs.rmSync(root,{recursive:true,force:true});
  }
}).catch(e=>{console.error(e);process.exitCode=1});
