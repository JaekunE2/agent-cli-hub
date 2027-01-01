'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const folder=(dir,sid)=>path.join(dir,'.claude/projects/demo',sid);
const child=(dir,sid)=>path.join(folder(dir,sid),'subagents/agent-child.jsonl');
const row=(content,type='assistant')=>JSON.stringify({type,message:{content}})+'\n';
module.exports=async({dir,p,width,id,errors})=>{
  const sid=id(width+2),sizes=[],pattern='**/api/session/subagent-detail?*';
  const once=()=>p.waitForResponse(pattern);
  const update=async(action)=>{
    const pending=once();
    await action();
    const r=await pending;
    a.equal(r.status(),200);
    sizes.push((await r.body()).length);
  };
  await update(()=>p.evaluate(sessionId=>openSubagentViewerModal(
    new URLSearchParams({sessionId}),{id:'review',name:'검증'}),sid));
  const d=p.locator('dialog.ts-subagent-viewer');
  await d.locator('li').last().waitFor();
  const next=()=>d.dispatchEvent('hook-event');
  await update(next);
  fs.appendFileSync(child(dir,sid),row('added'));
  await update(next);
  await d.locator('li').first().getByText(/added/).waitFor();
  a.equal(await d.locator('li').count(),100);
  a.ok(sizes[0]>300000&&sizes[1]<100&&sizes[2]<1000,sizes.join(','));
  await p.route(pattern,r=>r.continue({url:r.request().url()+'&termId=5555&expectedStartedAt=101'}),{times:1});
  const stale=once();
  await next();
  a.equal((await stale).status(),409);
  await d.locator('[data-ts-status]').filter({hasText:/세션 상태가 변경/}).waitFor();
  a.equal(errors.length,1);
  a.match(errors[0],/^Failed to load resource: .*409/);
  errors.shift();
  await p.keyboard.press('Escape');
  console.log('detail bytes',sizes.join(','));
};
module.exports.seed=(dir,sid)=>{
  fs.mkdirSync(path.dirname(child(dir,sid)),{recursive:true});
  fs.writeFileSync(folder(dir,sid)+'.jsonl',row('확인','user')+
    row([{type:'tool_use',name:'Agent',id:'review',input:{prompt:'검토',name:'Reviewer'}}]));
  fs.writeFileSync(child(dir,sid),row('검토','user')+
    Array.from({length:100},(_,i)=>row(i+'x'.repeat(3000))).join(''));
};
