'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const terms=['1','2','3','4','5'].map(id=>({id,agent:'codex',title:'Test '+id,status:'idle',exited:null,startedAt:Date.now()}));
  for(const t of terms.slice(1)) t.windowParent={termId:'1'};
  terms[1].calledByTermId=terms[2].calledByTermId='1';
  terms[4].windowParent={termId:'2'};
  terms[4].calledByTermId='2';
  const groups={groups:[{id:'a',name:'Team'},{id:'b',name:'Other'}],assignments:{'term:1':'a','term:3':'b'}};
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    if(u.pathname!=='/api/overview')return;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({terms,consoles:[],live:[],sessionGroups:groups}));
    return true;
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [1200,360]){
      const p=await b.newPage({viewport:{width,height:760},hasTouch:width<500});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const q=s=>p.locator(s).first();
      await q('[data-chat-prompt]').waitFor();
      const group=()=>q('.chat-comp-host').evaluate(el=>el._noteGroup()?.id);
      assert.equal(await group(),'a');
      if(width<500)await p.tap('#btnMenu');
      await q('[data-key="term:2"] .session-call').waitFor();
      assert.equal(await p.locator('#side .session-call').count(),3);
      await q('[data-session-menu]').click();
      await p.getByText('호출된 세션 (3)',{exact:true}).first().click();
      await q('[data-call-open="1"]').waitFor();
      assert.equal(await p.locator('[data-call-open]').count(),5);
      assert.equal(await p.evaluate(()=>sessionGroupForEntry({kind:'term',item:state.terms.find(t=>t.id==='5')})?.id),'a');
      await q('[data-call-open="3"]').click();
      await p.waitForFunction(()=>document.querySelector('.chat-comp-host')?._noteGroup?.()?.id==='b');
      assert.equal(await group(),'b');
      if(width===1200){
        await q('[data-key="term:3"]').click({button:'right'});
        await p.getByRole('menuitem',{name:'호출한 세션 · t:1',exact:true}).click();
        await q('[data-key="term:1"].sel').waitFor();
      }
      assert.deepEqual(errors,[]);
      console.log('PASS',width);
    }
  }finally{await b.close();await app.close()}
})()
