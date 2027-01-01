'use strict';
const a=require('node:assert/strict');
require('./chat-runtime-structured.cjs')(async({open,post,server,data:cwd,append,finish})=>{
  const send=async(body,status=200)=>{
    const r=await post('structured-chat',body);
    a.equal(r.status,status,body.action);
    return r.json();
  };
  const {id}=await send({action:'create',agent:'local',account:'gpt-oss',serverId:'fixture',group:'demo',cwd},201);
  await send({id,action:'send',text:'start',revision:0},202);
  const {queue}=await send({id,action:'queue',text:'next'.repeat(5000),deliveryId:'queue-unique-one'},202);
  const pages=[];
  for(const width of [360,390,1280]){
    const p=await open(width,null,width<500);
    await p.evaluate(id=>select({kind:'structured',id}),id);
    await p.getByText('a',{exact:true}).waitFor();
    await p.locator('[data-live-tools] li').first().waitFor();
    await p.evaluate(()=>{
      window.writes=0;
      new MutationObserver(m=>writes+=m.length).observe(document.querySelector('.chat-reply-in'),
        {attributes:true,childList:true,subtree:true});
    });
    pages.push(p);
  }
  const replies=pages.map(p=>p.waitForResponse(async r=>r.url().includes('/api/structured-chat?') &&
    (await r.json()).partial==='bc'));
  append('bc');
  for(const [i,p] of pages.entries()){
    const out=await (await replies[i]).json();
    await p.getByText('abc',{exact:true}).waitFor();
    a.equal(await p.locator('.structured-live-text').textContent(),'abc');
    a.equal(await p.locator('.chat-queue-row').count(),1);
    a.equal(await p.locator('[data-live-tools] li').count(),1);
    a.equal(await p.evaluate(()=>writes),0);
    a.equal(out.compact,1);
    a.equal(out.partialFrom,1);
    a.ok(!out.tools&&!out.queue);
    console.log('PASS compact delta and no composer writes',p.viewportSize().width,Buffer.byteLength(JSON.stringify(out)));
  }
  await send({id,action:'queue-remove',queueId:queue[0].id});
  for(const p of pages)await p.locator('[data-structured-queue]').waitFor({state:'hidden'});
  append('answer');
  finish();
  for(const p of pages){
    await p.getByText('abcanswer',{exact:true}).first().waitFor();
    await p.locator('[data-live-tools]').waitFor({state:'hidden'});
    a.equal(await p.getByText('abcanswer',{exact:true}).count(),1);
  }
  a.equal((await (await server.api('structured-chat?id='+id)).json()).status,'done');
  console.log('PASS Rust clears queue and tools, publishes one answer');
}).catch(e=>{console.error(e);process.exitCode=1});
