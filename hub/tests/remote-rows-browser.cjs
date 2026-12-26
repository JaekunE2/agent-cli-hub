'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const pack=require('../remote-rows')();
(async()=>{
  const term={id:'2',agent:'codex',exited:null,startedAt:1,title:'원본',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002'};
  let version=1,firstRead,firstChat,delta=false,bad=false;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    const send=obj=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(obj));return true;};
    const rows=u.searchParams.get('rows');
    if(u.pathname==='/api/overview')return send(pack({terms:[term],consoles:[],live:[],activeApiChats:[]},'ov',['terms','consoles','live','activeApiChats'],rows));
    if(u.pathname==='/api/term/read'){
      firstRead ||= Date.now();
      return send({ok:true,status:'idle',lines:[]});
    }
    if(u.pathname!=='/api/transcript')return false;
    firstChat ||= Date.now();
    await new Promise(r=>setTimeout(r,320));
    if(bad && rows){bad=false;return send({rowBase:'expired',messages:[99]});}
    const data=pack({total:2,etag:String(version),messages:[{role:'user',text:'질문입니다'},{role:'assistant',text:'응답 '+version}]},'chat',['messages'],rows);
    if(data.messages[0]===0)delta=true;
    return send(data);
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:740}});
    p.setDefaultTimeout(6000);
    await p.addInitScript(()=>{window.HUB_RELAY=true;});
    await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
    const check=i=>p.getByText('응답 '+i,{exact:true}).first().waitFor();
    await check(1);
    assert(Math.abs(firstRead-firstChat)<220);
    await p.evaluate(async()=>{state.terms[0].title='local';await refreshOverview()});
    assert.equal(await p.evaluate(()=>state.terms[0].title),'원본');
    for(version=2;version<=3;version++){
      bad=version===3;
      await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
      await check(version);
      assert.equal(await p.getByText('질문입니다',{exact:true}).count(),1);
    }
    assert(delta&&!bad);
    console.log('PASS remote rows, recovery and parallel request gap (ms)',Math.abs(firstRead-firstChat));
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
