'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const state={calls:[]},fake=require('../../scripts/native-structured-fake.cjs')(state);
const widths=[1280,390];
function seed(dir){
  const url='http://127.0.0.1:'+fake.address().port+'/v1';
  const servers=[{id:'fixture',label:'test',url,protocol:'openai',models:['demo']}];
  fs.writeFileSync(path.join(dir,'data','local-llm-servers.json'),JSON.stringify(servers));
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true);
  const codex=i=>cli.replace(id(1),id(i));
  require('./transport-parity-scope.cjs').seed(dir,id,codex);
  const msg=text=>JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role:'assistant',content:[{type:'output_text',text}]}})+'\n';
  widths.forEach((w,i)=>{
    const first=fs.readFileSync(cli,'utf8');
    fs.writeFileSync(codex(w),first+msg('합성 응답 1'));
    fs.writeFileSync(codex(w+1),first+Array.from({length:119},(_,n)=>msg(n+'가'.repeat(500))).join(''));
    fs.copyFileSync(codex(w+1),codex(w+5));
    require('./transport-parity-subagent.cjs').seed(dir,id(w+2));
  });
  return {id,codex,msg};
}
async function run(){
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  try{
    await require('./phase-fixture.cjs')(seed,async ctx=>{
      for(const width of widths){
        for(const name of ['scope','stream','subagent','rows','direct','rebind']){
          const p=await ctx.open(width,p=>p.addInitScript(()=>{window.HUB_RELAY=true}),width===390);
          p.setDefaultTimeout(9000);
          try{
            await require('./transport-parity-'+name+'.cjs')({...ctx,...ctx.data,width,p,state});
            a.deepEqual(ctx.errors,[]);
            console.log('PASS transport',name,width);
          }finally{await p.close()}
        }
      }
    });
  }finally{fake.close()}
}
run().catch(e=>{
  console.error((e.code&&e.code!=='ERR_ASSERTION'?e.code:e.message.split('?')[0]).slice(0,210),
    e.stack?.match(/transport-parity-[\w-]+\.cjs:\d+/g));
  process.exitCode=1;
});
