'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  const p=await b.newPage();
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(5500);
  await p.goto(app.url);
  await p.evaluate(()=>{
    const real=window.fetch;
    const chat={agent:'codex',id:'chat-test',cwd:'D:\\demo',account:'demo',revision:1,
      messages:[{role:'user',text:'q'}],status:'working',partial:'start'};
    window.calls=0;
    window.fetch=(path,opts)=>{
      if(!path.startsWith('/api/structured-chat?'))return real(path,opts);
      window.calls++;
      if(calls===1){
        window.obsolete=opts.signal;
        return new Promise(resolve=>{window.delayed=()=>resolve(Response.json({...chat,partial:'old'}))});
      }
      return Promise.resolve(Response.json({...chat,status:'done',revision:2,partial:'',
        messages:[...chat.messages,{role:'assistant',text:'recovered'}]}));
    };
    mountStructuredChat(document.querySelector('#view'),viewGen,chat);
  });
  await p.waitForFunction(()=>window.obsolete);
  const input=p.locator('textarea[aria-label="메시지"]');
  await input.fill('new draft');
  await p.evaluate(()=>window.dispatchEvent(new Event('hub-reconnected')));
  await p.getByText('recovered',{exact:true}).waitFor();
  assert.ok(await p.evaluate(()=>obsolete.aborted));
  await p.evaluate(()=>{delayed();return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
  assert.equal(await input.inputValue(),'new draft');
  assert.equal(await p.locator('[data-structured-row]').count(),2);
  assert.equal(await p.locator('.structured-live-text').count(),0);
  await p.evaluate(async()=>{await select({kind:'home'});dispatchEvent(new Event('online'))});
  assert.equal(await p.evaluate(()=>calls),2);
  assert.deepEqual(errors,[]);
  console.log('PASS stale stream cancelled, later response ignored, navigation stops polling');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
