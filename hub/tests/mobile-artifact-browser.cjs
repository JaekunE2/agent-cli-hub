'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(dir=>{
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true),sid=id(1);
  const text=path.join(dir,'final & report.txt'),zip=path.join(dir,'sample.zip');
  const data=Buffer.alloc(524291,7);
  data.write('end',524288);
  fs.writeFileSync(text,'sample reply');
  fs.writeFileSync(zip,data);
  const pinned=[text,zip].map(path=>({path,addedAt:Date.now()}));
  fs.writeFileSync(path.join(dir,'artifacts-store.json'),JSON.stringify({[sid]:{pinned,hidden:[]}}));
  const message=(role,text,type)=>JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role,content:[{type,text}]}})+'\n';
  fs.appendFileSync(cli,message('user','"'+text+'"','input_text')+
    message('assistant','[보고서]('+zip.replaceAll('\\','/')+')','output_text'));
  return {sid,zip,data};
},async ctx=>{
  for(const width of [320,390]){
    const page=await ctx.open(width,null,true);
    await page.setViewportSize({width,height:760});
    await page.evaluate(id=>{
      applyStyle('sakuga');
      select({kind:'recent',id},'chat',true);
    },ctx.data.sid);
    await require('./mobile-artifact-preview.cjs')(page);
    assert.deepEqual(ctx.errors,[]);
    console.log('PASS mobile SMART and attachment preview',width);
    await page.close();
  }
  await require('./mobile-artifact-relay.cjs')(ctx);
}).catch(e=>{
  console.error(e.message.split('?')[0].slice(0,260),e.stack?.match(/mobile-artifact-[\w-]+\.cjs:\d+/g));
  process.exitCode=1;
});
