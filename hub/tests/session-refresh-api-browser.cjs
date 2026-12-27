'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(5000);
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/chat-progress?*',r=>r.fulfill({json:{available:true,enabled:false}}));
    const posts=[];
    for(const kind of ['gemini','structured']){
      const chat={id:kind==='gemini'?'gemini-demo':'chat-demo',model:'test',agent:'local',
        cwd:'D:/demo',account:'test',status:'done',revision:1,partial:'',
        messages:[{role:'user',text:'처음'}]};
      await p.route('**/api/'+kind+'-chat*',r=>{
        if(r.request().method()!=='GET')posts.push(kind);
        return r.fulfill({json:chat});
      });
      await p.evaluate(({kind,chat})=>{
        if(kind==='gemini')return select({kind,id:chat.id});
        stopView();
        state.sel={kind,id:chat.id};
        setBar('');
        mountStructuredChat(document.querySelector('#view'),viewGen,chat);
      },{kind,chat});
      const input=p.locator('.chat-reply-in textarea').last();
      await input.fill('작성 중인 내용');
      chat.messages.push({role:'assistant',text:'다른 기기에서 받은 답변'});
      chat.revision++;
      await p.evaluate(()=>{void sessionRefresh.run()});
      await p.locator('.ptr-pill.complete').waitFor();
      assert.equal(await p.locator('.chat-scroll').getByText('다른 기기에서 받은 답변').count(),1,kind);
      assert.equal(await input.inputValue(),'작성 중인 내용');
    }
    assert.deepEqual(posts,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS Gemini and structured refresh preserve draft');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
