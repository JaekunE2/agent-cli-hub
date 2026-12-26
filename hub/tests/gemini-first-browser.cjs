'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 const gate=Promise.withResolvers();
 try{
  const p=await b.newPage({viewport:{width:1280,height:790}});
  const sent=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(4500);
  const chat={id:'gemini-fixture',model:'demo',account:'first',cwd:'D:\\demo',messages:[]};
  await p.route('**/api/upload?*',r=>r.fulfill({json:{path:'D:/uploads/file.png'}}));
  await p.route('**/api/gemini-chat*',async r=>{
   const req=r.request(),q=new URL(req.url()).searchParams;
   const reply=json=>r.fulfill({json});
   if(req.method()==='GET'){
    if(q.has('account'))return reply({models:[]});
    if(q.has('image'))return r.fulfill({status:204});
    if(!q.has('id'))return reply({chats:[],accounts:[{id:'first',label:'demo'}],model:'demo'});
   }else{
    const body=req.postDataJSON();
    if(body.action!=='create'){
     sent.push(body.text);
     if(sent.length>1)return r.fulfill({status:503,json:{error:'test error'}});
     await gate.promise;
     chat.messages=[{role:'user',text:body.text},{role:'assistant',text:'ok'}];
    }
   }
   return reply(chat);
  });
  await p.goto(app.url);
  await p.evaluate(()=>select({kind:'gemini',cwd:'D:\\demo'}));
  const field=p.locator('.chat-reply-in textarea');
  await field.fill('first');
  await field.press('Enter');
  await p.locator('.msg-pending').waitFor();
  await field.fill('second');
  await p.locator('.fpick').first().setInputFiles({name:'file.png',mimeType:'image/png',buffer:Buffer.from('test')});
  await p.waitForSelector('[data-att-ready]');
  gate.resolve();
  await p.waitForFunction(()=>state.sel.id==='gemini-fixture');
  await p.getByText('ok',{exact:true}).waitFor();
  assert.equal(await field.inputValue(),'second');
  await p.waitForSelector('[data-att-ready]');
  await field.press('Enter');
  await p.getByText('test error',{exact:true}).waitFor();
  assert.equal(await field.inputValue(),'second');
  await p.waitForSelector('[data-att-ready]');
  assert.deepEqual(sent,['first','second']);
  assert.deepEqual(errors,[]);
  console.log('PASS first chat transfer and failed image');
 }finally{gate.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
