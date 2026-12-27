'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

module.exports=async function verify(run,width=390){
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const rows=data.messages,errors=[];
    function add(n){
      for(let i=0;i<n;i++)rows.push({role:'assistant',text:'답변 '+rows.length});
      data.rev++;
    }
    add(220);
    const p=await b.newPage({viewport:{width,height:760},isMobile:width<500,hasTouch:width<500});
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(7000);
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const feed=p.locator('.chat-scroll'),box=p.locator('[data-chat-prompt]:visible').first();
    const select=id=>p.evaluate(id=>select({kind:'term',id},'chat'),id);
    const leave=async()=>{await select('1');await p.getByText('other',{exact:true}).waitFor()};
    const evict=()=>p.evaluate(()=>chatTranscriptCache.clear());
    const current=()=>p.waitForFunction(n=>document.querySelector('.chat-scroll')._chatTranscriptEnd===n,rows.length);
    const here=async()=>{await select('2');await current()};
    const latest=p.locator('.chat-shell .chat-conn-bar .scroll-bottom-btn');
    const anchor=feed.locator('[data-gi="181"]');
    const offset=()=>anchor.evaluate(el=>el.getBoundingClientRect().top-el.closest('.chat-scroll').getBoundingClientRect().top);
    const refresh=()=>feed.evaluate(el=>el._refreshSession());
    await current();
    await anchor.evaluate(el=>el.scrollIntoView({block:'start'}));
    await latest.waitFor();
    await run({p,data,rows,feed,box,leave,select,evict,add,here,anchor,offset,latest,refresh});
    assert.deepEqual(errors,[]);
  }finally{await b.close();await app.close()}
};
