'use strict';
const a=require('node:assert/strict');
module.exports=async(base,key)=>{
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    p.setDefaultTimeout(3000);
    const auth=await p.request.get(base+'/api/auth/cookie',{headers:{'x-token':key}});
    a.equal(auth.status(),200);
    await p.goto(base+'/api/webapps/llm/view/');
    await p.frameLocator('iframe').getByRole('heading',{name:'LLM demo'}).waitFor();
    const frame=p.frames()[1];
    a.equal(await frame.evaluate(()=>window.origin),'null');
    a.equal(await frame.evaluate(()=>{try{return parent.document.title}catch{return 'isolated'}}),'isolated');
    a.equal(await frame.evaluate(()=>JSON.parse(HL.llmModels()).models[0].name),'mock');
    await frame.evaluate(()=>{
      window.LLM={chunk:(id,content)=>document.querySelector('h1').textContent=JSON.parse(content).answer};
      HL.llmReq(1,'POST','/api/chat',JSON.stringify({model:'mock',messages:[]}));
    });
    await frame.getByRole('heading',{name:'ok'}).waitFor();
    a.deepEqual(errors,[]);
  }finally{await browser.close()}
};
