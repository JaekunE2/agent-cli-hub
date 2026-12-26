'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
async function check(browser,width){
  const {app,data}=await require('./chat-session-fixture')();
  const p=await browser.newPage({viewport:{width,height:800}});
  const errors=[];
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  try{
    await p.addInitScript(()=>{
      window.HUB_RELAY=true;
      const fetchNow=window.fetch;
      window.reads=[];
      window.fetch=async function(path,opts){
        if(!window.slow || !/^\/api\/(term\/read|transcript)\?/.test(path))return fetchNow(path,opts);
        const term=path.startsWith('/api/term/');
        const record={term,aborted:false};
        reads.push(record);
        opts?.signal?.addEventListener('abort',()=>record.aborted=true,{once:true});
        if(term || slow===2)await new Promise(r=>setTimeout(r,1200));
        const res=await fetchNow(path,opts);
        record.end=performance.now();
        return res;
      };
    });
    const open=id=>p.evaluate(id=>select({kind:'term',id},'chat'),id);
    data.messages.splice(0,Infinity,{role:'user',text:'요청'},{role:'assistant',text:'기존 내용'});
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.locator('.chat-live-pre').waitFor();
    await open('1');
    await p.getByText('other',{exact:true}).waitFor();
    data.messages.push({role:'assistant',text:'새 결과'});
    data.rev++;
    await p.evaluate(()=>window.slow=1);
    await open('2');
    await p.getByText('새 결과',{exact:true}).first().waitFor();
    const timing=await p.evaluate(()=>{
      const history=reads.find(x=>!x.term);
      return {width:innerWidth,afterRead:Math.round(performance.now()-history.end),waiting:reads.some(x=>x.term&&!x.end)};
    });
    data.messages.push({role:'assistant',text:'후속 결과'});
    data.rev++;
    await p.evaluate(()=>{void document.querySelector('.chat-scroll')._triggerPoll()});
    await p.getByText('후속 결과',{exact:true}).first().waitFor();
    const terms=await p.evaluate(()=>reads.filter(x=>x.term));
    console.log(timing,terms);
    assert.equal(terms.length,1);
    assert.ok(!terms[0].end);
    await p.waitForFunction(()=>reads.some(x=>x.term&&x.end));
    await p.evaluate(()=>{
      window.slow=2;
      window.reads=[];
      void document.querySelector('.chat-scroll')._triggerPoll();
    });
    await p.waitForFunction(()=>reads.some(x=>x.term)&&reads.some(x=>!x.term));
    await p.evaluate(()=>window.slow=0);
    await open('1');
    await p.getByText('other',{exact:true}).waitFor();
    assert.ok(timing.waiting);
    assert.ok(await p.evaluate(()=>reads.every(x=>x.aborted)));
    assert.deepEqual(errors,[]);
  }finally{await p.close();await app.close();}
}
(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{for(const w of [390,1280])await check(browser,w);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
