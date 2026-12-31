'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage();
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(app.url+'/?open=t:1&tab=chat');
  await p.locator('.chat[data-painted]').waitFor({timeout:5500});
  const result=await p.evaluate(async()=>{
   const box=document.createElement('div');
   box.innerHTML='<select></select><input><select></select>';
   document.body.append(box);
   const [modelPick,modelIn,effortSel]=box.children;
   const models=[{id:'a',label:'Model A'},{id:'b',label:'Model B'}];
   const efforts=[{id:'',label:'Default'},{id:'low',label:'Low'},{id:'high',label:'High'}];
   state.cliOptions={codex:{models,efforts},claude:{models:models.slice(1),efforts:efforts.slice(0,1)}};
   const ctl=createCliModelEffortController({modelPick,modelIn,effortSel,initialKind:'codex',
      initialModel:'a',initialEffort:'low',allowCustomModel:true,useSavedDefaults:false,persistDefaults:false});
   const m=modelPick.options[1],e=effortSel.options[1];
   modelPick.value='b';
   modelPick.dispatchEvent(new Event('change'));
   await Promise.resolve();
   const selected=ctl.getValues();
   ctl.syncFromTerm('codex','a','high');
   const stable=[m===modelPick.options[1],e===effortSel.options[1],modelPick.value,effortSel.value];
   models[0].label='Renamed';
   ctl.repaintProject();
   const rename=[modelPick.options[1].textContent,e===effortSel.options[1]];
   ctl.setCli('claude','custom-model','');
   const custom=[modelIn.value,modelIn.style.display,effortSel.disabled];
   ctl.setCli('codex');
   return {selected,stable,rename,custom,restored:ctl.getValues(),enabled:!effortSel.disabled};
  });
  assert.deepEqual(result,{selected:{kind:'codex',model:'b',effort:'low',serviceTier:''},stable:[true,true,'a','high'],
    rename:['Renamed',true],custom:['custom-model','',true],restored:{kind:'codex',model:'a',effort:'high',serviceTier:''},enabled:true});
  assert.deepEqual(errors,[]);
  console.log('PASS CLI option reuse, edits, labels, custom model and agent switch');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
