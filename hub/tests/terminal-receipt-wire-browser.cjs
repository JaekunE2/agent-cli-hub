'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',status:'idle',startedAt:123,exited:null};
 const sent=[],checks=[],errors=[];
 const fs=require('node:fs'),path=require('node:path'),tmp=require('node:os').tmpdir();
 const dir=fs.mkdtempSync(path.join(tmp,'hub-wire-'));
 const receive=require('../terminal-receipts').terminalReceipts(dir);
 const executed=[];
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
   const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return true};
   if(u.pathname==='/api/overview')return json({terms:[term],features:{deliveryReceipts:true,deliveryLookup:true}});
   if(!['/api/term/send','/api/term/delivery'].includes(u.pathname))return false;
   let raw='';for await(const part of req)raw+=part;
   const body=JSON.parse(raw);
   const write=u.pathname.endsWith('/send');
   (write?sent:checks).push(body);
   const [status,result]=await receive(body,write?()=>{executed.push(body.text);return [200,{ok:true}]}:null);
   if(write&&sent.length===1){req.socket.destroy();return true}
   if((write&&body.text==='second'&&!result.replayed)||(!write&&checks.length===1)){
     res.writeHead(200,{'Content-Type':'application/json'});
     res.write('{"ok":');
     setTimeout(()=>req.socket.destroy(),20);
     return true;
   }
   res.statusCode=status;
   return json(result);
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
   const p=await b.newPage({viewport:{width:390,height:740},isMobile:true,hasTouch:true});
   p.setDefaultTimeout(10000);
   p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>window.HUB_RELAY=true);
   await p.goto(app.url+'/?open=t:2&tab=chat');
   const input=p.locator('[data-chat-prompt]:visible').first();
   for(const text of ['first','second']){
     await input.fill(text);
     await input.press('Enter');
   }
   await input.fill('draft');
   await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
   assert.deepEqual(executed,['first','second']);
   assert.ok(checks.length>=2&&checks.every(x=>sent.some(y=>y.deliveryId===x.deliveryId)));
   assert.equal(await input.inputValue(),'draft');
   assert.deepEqual(errors,[]);
   console.log('PASS TCP loss after acceptance and during receipt check',sent.length,checks.length,executed.length);
 }finally{await b.close();await app.close();if(path.dirname(dir)===tmp)fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
