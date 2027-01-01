'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const run=require('./phase-fixture.cjs'),{share,smart,fit}=require('./w2-visual-common.cjs');
function seed(dir){
  const base=path.join(dir,'.codex/sessions/2026/12/01');
  fs.mkdirSync(base,{recursive:true});
  const id=i=>'10000000-1111-4222-8333-'+String(i).padStart(12,'0');
  const meta={type:'session_meta',payload:{source:'cli',cwd:dir}};
  for(let i=0;i<32;i++){
    const m={type:'response_item',timestamp:new Date(Date.now()-60000*i).toISOString(),
      payload:{type:'message',role:'user',content:[{type:'input_text',text:'W2 run '+i}]}};
    fs.writeFileSync(path.join(base,'rollout-'+id(i)+'.jsonl'),JSON.stringify(meta)+'\n'+JSON.stringify(m)+'\n');
  }
  fs.writeFileSync(path.join(dir,'session-groups.json'),JSON.stringify({version:1,
    groups:[{id:'test',name:'W2 fixture',color:'blue'}],assignments:{['sid:'+id(1)]:'test'},groupOrders:{}}));
  return id(0);
}
async function test({open,data:id}){
  for(const width of [1280,390]){
    const p=await open(width,null,width===390);
    await p.waitForFunction(id=>state.recent?.some(r=>r.sessionId===id),id);
    await p.evaluate(id=>select({kind:'recent',id},'chat'),id);
    const input=p.locator('[data-chat-prompt]:visible').first();
    await input.fill('W2 draft '+width);
    const en=process.env.ACH_LANG==='en';
    a.equal(await p.locator('html').getAttribute('lang'),process.env.ACH_LANG);
    await smart(p,en);
    if(!en){
      await share(p,'#btnRecMore');
      await require('./w2-visual-panels.cjs')(p,width);
    }
    await fit(input);
    a.equal(await input.inputValue(),'W2 draft '+width);
    a.equal(await p.locator('#btnMultiMonitor,[data-face-toggle],.bar-face-btn,#bar .bar-tab-seg').count(),0);
    console.log('PASS',width,en?'English reporting':'sharing, sidebar groups, keyboard, edge menus','and draft');
  }
}
(async()=>{
  for(const lang of ['ko','en']){
    process.env.ACH_LANG=lang;
    await run(seed,test);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
