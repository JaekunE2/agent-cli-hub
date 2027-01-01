'use strict';
const {chromium}=require('playwright');
module.exports=async function heldFixture({uncertain=false}={}){
  const term={id:'2',agent:'codex',title:'Test',status:'idle',exited:null,startedAt:12345,sessionId:'original'};
  const incoming=[],checks=[],errors=[];
  let release,hidden=false;
  const wait=new Promise(done=>release=done);
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    const json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));return true};
    if(u.pathname==='/api/overview')return json({terms:hidden?[]:[term],features:{deliveryReceipts:true,deliveryLookup:true}});
    if(!['/api/term/send','/api/term/delivery'].includes(u.pathname))return false;
    let raw='';for await(const part of req)raw+=part;
    const data=JSON.parse(raw);
    if(u.pathname.endsWith('delivery')){
      return json({ok:false,code:'DELIVERY_MISSING'});
    }
    incoming.push(data);
    if(incoming.length===1){await wait;return json({ok:false,delivery:'not-sent',error:'held test'})}
    if(uncertain && incoming.length===2)return json({ok:false,delivery:'unconfirmed'});
    return json({ok:true});
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  const ctx=await b.newContext({viewport:{width:375,height:800},isMobile:true,hasTouch:true});
  const open=async(sender=false)=>{
    const p=await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror',err=>errors.push(err.message));
    // Opening a second tab can take longer than the sender's receipt timer.
    // Only the first tab may probe its outstanding write once, with the exact same body.
    let first,answered=false,probed=false;
    p.on('request',req=>{
      if(sender && !first && req.url().endsWith('/api/term/send'))first=req;
      if(!req.url().endsWith('/api/term/delivery'))return;
      if(!first || answered)return checks.push(req.postDataJSON());
      if(probed || req.postData()!==first.postData())errors.push('unexpected in-flight lookup');
      probed=true;
    });
    p.on('response',res=>{if(res.request()===first)answered=true;});
    await p.goto(app.url+'/?open=t:2&tab=chat',{waitUntil:'domcontentloaded',timeout:15000});
    return p;
  };
  const start=async()=>{
    const p=await open(true);
    const input=p.locator('[data-chat-prompt]:visible').first();
    for(const text of ['A','B']){
      await input.fill(text);
      await input.press('Enter');
      await p.waitForFunction(el=>!el.value,await input.elementHandle());
    }
    return p;
  };
  return {ctx,open,start,release,incoming,checks,errors,term,
    hide(value){hidden=value},
    async close(){release();await b.close();await app.close()}
  };
};
