'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'delivery-web-'));
  const calls=[],errors=[],posts=[],hub={baseDir};
  let release,drop=true;
  const hold=new Promise(resolve=>{release=resolve;});
  const chats=require('../structured-chat').createStructuredChat(hub,{
    accounts:()=>[{id:'model'}],
    async run(chat,text,actions){
      calls.push(text);
      if(text==='first')await hold;
      actions.finishText(text+' done');
    }
  });
  const chat=chats.create({agent:'local',cwd:baseDir,account:'model'});
  const handle=require('../structured-chat-routes')(chats,hub);
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname!=='/api/structured-chat')return;
    let body;
    if(req.method==='POST'){
      let raw='';for await(const c of req)raw+=c;
      body=JSON.parse(raw);posts.push(body);
      if(body.text==='third' && drop){drop=false;res.writeHead(503).end();return true;}
    }
    return handle(url.pathname,url,req,res,()=>body,(_,status,data)=>{
      if(['first','second'].includes(body?.text))return res.writeHead(502).end();
      res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data));
    });
  });
  const browser=await chromium.launch({args:['--disable-gpu']}),page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  const send=async text=>{
    await page.fill('textarea[aria-label="메시지"]',text);
    await page.click('form .chat-send-btn');
    await page.waitForFunction(()=>!document.querySelector('textarea[aria-label="메시지"]').value);
  };
  try{
    await page.goto(app.url);
    await page.evaluate(chat=>mountStructuredChat(document.querySelector('#view'),viewGen,chat),chat);
    await send('first');
    await send('second');
    assert.equal(chats.load(chat.id).queue.length,1);
    release();
    await page.getByText('second done',{exact:true}).waitFor();
    await send('third');
    await page.getByText('third done',{exact:true}).waitFor();
    assert.deepEqual(calls,['first','second','third']);
    assert.deepEqual(posts.map(p=>p.action),['send','receipt','queue','receipt','send','receipt','send']);
    assert.equal(posts[4].deliveryId,posts[6].deliveryId);
    assert.deepEqual(errors,[]);
    console.log('PASS after response loss on send, queue and missed request');
  }catch(e){console.error(errors,calls,posts.map(p=>p.action),await page.locator('[data-structured-status]').allTextContents());throw e;}
  finally{release();await browser.close();await app.close();fs.rmSync(baseDir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
