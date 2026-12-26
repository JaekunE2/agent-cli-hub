'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')(),b=await chromium.launch({args:['--disable-gpu']});
  const pending=Promise.withResolvers(),accepted=Promise.withResolvers();
  const cursors=[],inputs=[],errors=[];
  let resume=false;
  const delayed=Promise.withResolvers(),release=Promise.withResolvers();
  try{
    const p=await b.newPage({viewport:{width:390,height:804},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      const Native=WebSocket;
      window.WebSocket=class extends Native{
        constructor(url,...args){
          if(url.includes('/ws/term?'))throw Error('blocked');
          return new Native(url,...args);
        }
      };
    });
    await p.route('**/api/term/stream*',async r=>{
      const req=r.request();
      if(req.method()==='POST'){
        const {data}=req.postDataJSON();
        if(data){
          inputs.push(data);
          await pending.promise;
          await r.fulfill({json:{ok:true}});
          accepted.resolve();
          return;
        }
        return r.fulfill({json:{ok:true}});
      }
      const cursor=new URL(req.url()).searchParams.get('cursor');
      cursors.push(cursor);
      if(!resume&&cursor==='a'){
        delayed.resolve();
        await release.promise;
        return r.fulfill({json:{data:'stale',cursor:'old'}}).catch(()=>{});
      }
      const data=cursor===''?'ready\r\n':resume&&cursor==='a'?'\x1b[6nresumed':'';
      return r.fulfill({json:{data,reset:!cursor,cursor:resume?'b':'a',rows:24,cols:80}});
    });
    await p.goto(app.url+'/?open=t:2&tab=screen');
    await p.locator('.xterm-rows').filter({hasText:'ready'}).waitFor();
    await p.focus('.xterm-helper-textarea');
    const sending=p.waitForRequest(r=>r.url().includes('/term/stream')&&r.method()==='POST'&&r.postDataJSON().data==='z');
    await p.keyboard.type('z');
    await sending;
    await Promise.race([delayed.promise,p.waitForTimeout(1500)]);
    assert.ok(cursors.includes('a'));
    const tab=name=>p.locator('#bar [data-dock-toggle='+name+']').click();
    await tab('chat');
    await p.waitForTimeout(120);
    pending.resolve();
    await accepted.promise;
    const before=cursors.length;
    await p.waitForTimeout(1100);
    assert.equal(cursors.length,before);
    resume=true;
    await tab('term');
    await p.locator('.xterm-rows').filter({hasText:'resumed'}).waitFor();
    release.resolve();
    await p.waitForTimeout(180);
    assert.ok(!cursors.includes('old'));
    assert.equal(cursors[before],'a');
    assert.deepEqual(inputs,['z']);
    assert.deepEqual(errors,[]);
    console.log('PASS HTTP input, late response and cursor');
  }finally{release.resolve();pending.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
