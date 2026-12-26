'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
async function durable(lan){
  const term={id:'2',agent:'codex',title:'Test',status:'idle',exited:null,startedAt:12345};
  const incoming=[],errors=[];
  let release, checks=0;
  const wait=new Promise(done=>release=done);
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    const json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));return true};
    if(u.pathname==='/api/overview')return json({terms:[term],features:{deliveryReceipts:true,deliveryLookup:true}});
    if(!['/api/term/send','/api/term/delivery'].includes(u.pathname))return false;
    let raw=''; for await(const part of req)raw+=part;
    const data=JSON.parse(raw);
    if(u.pathname.endsWith('delivery')){
      assert.deepEqual(data,incoming[0]);
      checks++;
      if(checks===1){res.writeHead(503);res.end('busy');return true;}
      if(checks===2)return json({ok:false,code:'DELIVERY_UNKNOWN'});
      if(checks===3)return json({ok:false,code:'DELIVERY_MISSING'});
      return json({ok:true,replayed:true});
    }
    incoming.push(data);
    if(incoming.length===1)await wait;
    return json({ok:true});
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const ctx=await b.newContext({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    if(lan)await ctx.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
    const page=async()=>{
      const p=await ctx.newPage();
      p.setDefaultTimeout(8000);
      p.on('pageerror',err=>errors.push(err.message));
      await p.goto(app.url+'/?open=t:2&tab=chat');
      return p;
    };
    const p=await page();
    const input=p.locator('[data-chat-prompt]:visible').first();
    for(const text of ['A','B']){
      await input.fill(text);
      await input.press('Enter');
      await p.waitForFunction(el=>!el.value,await input.elementHandle());
    }
    await p.waitForFunction(()=>[...chatOutboxes.values()].flat().length===2);
    await p.waitForTimeout(200);
    assert.equal(incoming.length,1);
    await p.reload();
    release();
    await p.locator('.msg-pending').getByText('접수 확인 중…',{exact:true}).first().waitFor();
    await p.waitForFunction(()=>booted&&!chatOutboxes.size&&!chatSendRecovery.size);
    assert.equal(checks,4);
    assert.deepEqual(incoming.map(d=>d.text),['A','B']);
    await ctx.setOffline(true);
    await input.fill('C');
    await input.press('Enter');
    await p.waitForFunction(el=>!el.value,await input.elementHandle());
    await p.close();
    await ctx.setOffline(false);
    const second=await page();
    await second.waitForTimeout(1400);
    assert.deepEqual(incoming.map(d=>d.text),['A','B','C']);
    assert.equal(new Set(incoming.map(d=>d.deliveryId)).size,3);
    assert.deepEqual(errors,[]);
    console.log('PASS reload and closed tab',lan?'LAN':'Web Locks');
  }finally{release();await b.close();await app.close()}
}
durable(false).then(()=>durable(true)).catch(e=>{console.error(e);process.exitCode=1});
