'use strict';
const assert=require('node:assert/strict');
module.exports=async(page,server,key,cwd,sessionId)=>{
  const id='81';
  const pty=async(route,body)=>{
    const r=await fetch('http://127.0.0.1:'+server.id.ptyPort+'/'+route,{
      method:'POST',headers:{'x-token':key},body:JSON.stringify({id,...body})});
    assert.equal(r.status,200);
    return r.json();
  };
  const t=await pty('spawn',{cmd:process.execPath,cwd,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    args:['-e',"console.log('preview');process.stdin.once('data',()=>process.exit(0));setTimeout(()=>process.exit(0),20000)"],
    meta:{agent:'codex',sessionId}});
  try{
    const end=t.startedAt+3;
    await pty('meta',{meta:{status:'idle',lastInputAt:end-2,turnEndedAt:end}});
    const statuses=[];
    page.on('response',r=>{if(r.url().endsWith('/api/term/seen'))statuses.push(r.status())});
    const response=page.waitForResponse(r=>r.url().endsWith('/api/term/seen'),{timeout:5000});
    await page.evaluate(({id,sessionId,startedAt,end})=>{
      markTermSeen({id,sessionId,startedAt,status:'idle',lastInputAt:end-2,turnEndedAt:end-1});
    },{id,sessionId,startedAt:t.startedAt,end});
    assert.equal((await (await response).json()).seenAt,end-1);
    const data=await (await server.api('overview')).json();
    assert.equal(data.terms.find(v=>String(v.id)===id).unreadDone,true);
    for(const [width,tab] of [[390,'chat'],[390,'screen'],[1280,'chat'],[1280,'screen']]){
      await page.setViewportSize({width,height:844});
      await page.goto(new URL('/?open=t:'+id+'&tab='+tab,page.url()).href);
      await page.waitForFunction(tab=>booted&&state.tab===tab,tab,{timeout:5000});
      await page.locator(tab==='screen'?'.xterm:visible':'[data-chat-tools]:visible').first().waitFor({timeout:5000});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.evaluate(()=>toggleServerStatusPopover(document.querySelector('#brandHome')));
      await page.locator('.srv-row:visible').filter({hasText:'Rust / Rust'}).first().waitFor({timeout:3000});
      await page.keyboard.press('Escape');
      await page.keyboard.press('Tab');
    }
    assert(statuses.length>=2&&statuses.every(v=>v===200),JSON.stringify(statuses));
  }finally{
    await pty('write',{data:'end\r'});
    await page.waitForTimeout(500);
  }
};
