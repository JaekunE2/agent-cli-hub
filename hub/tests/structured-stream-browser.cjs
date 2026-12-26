'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {updateSince}=require('../structured-chat-updates');
(async()=>{
  const chat={id:'chat-stream',agent:'local',account:'demo',cwd:'D:\\demo',status:'working',
    revision:1,messages:[{role:'user',text:'start'}],partial:'a',phase:'responding',toolSeq:2,
    tools:[{name:'check',outcome:'done'}],queue:[{id:'q',text:'next'.repeat(5000)}]};
  const calls=[];
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    if(u.pathname!=='/api/structured-chat')return;
    calls.push(changes=>{
      Object.assign(chat,changes);
      const out=updateSince(chat,u.searchParams);
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(out));
      return out;
    });
    return true;
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(5000);
    await p.goto(app.url);
    await p.evaluate(c=>mountStructuredChat(document.querySelector('#view'),viewGen,c),chat);
    const next=async i=>{
      for(let n=0;!calls[i]&&n<125;n++)await p.waitForTimeout(40);
      assert.ok(calls[i]);
    };
    await next(0);
    await p.evaluate(()=>{
      window.writes=0;
      new MutationObserver(m=>writes+=m.length).observe(document.querySelector('.chat-reply-in'),
        {attributes:true,childList:true,subtree:true});
    });
    calls[0]({});
    await next(1);
    const out=calls[1]({partial:'abc'});
    await next(2);
    assert.equal(await p.locator('.structured-live-text').textContent(),'abc');
    assert.equal(await p.locator('.chat-queue-row').count(),1);
    assert.equal(await p.locator('[data-live-tools] li').count(),1);
    const edits=await p.evaluate(()=>writes);
    console.log('composer writes',edits,'packet',Buffer.byteLength(JSON.stringify(out)));
    assert.equal(edits,0);
    assert.ok(!out.tools&&!out.queue);
    calls[2]({tools:[],toolSeq:3,queue:[]});
    await next(3);
    assert.ok(await p.locator('[data-structured-queue]').isHidden());
    assert.ok(await p.locator('[data-live-tools]').isHidden());
    calls[3]({messages:[...chat.messages,{role:'assistant',text:'answer'}],revision:2,status:'done',partial:''});
    await p.getByText('answer',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS compact updates and clears');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
