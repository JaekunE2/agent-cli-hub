'use strict';
const a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const seed=require('./project-mobile-parity-fixture.cjs');
async function check({open,data,server},width){
  const touch=width===390;
  const writes=[];
  const p=await open(width,p=>p.on('request',r=>{
    if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/projects/task-chat')writes.push(r.postDataJSON());
  }),touch);
  const board=async()=>{
    await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
    await p.evaluate(()=>openProject('mobile','board'));
    await p.locator('[data-subchat-task=main]').waitFor();
  };
  const read=async(id='main',requestId='')=>(await(await server.api(
    'projects/task-chat?projectId=mobile&taskId='+id+'&requestId='+requestId)).json());
  const hit=el=>touch?el.tap():el.press('Enter');
  const box=p.locator('#subChatIn'),send=p.locator('#subChatSend'),msgs=p.locator('#subChatMsgs');
  const chat=async id=>{
    await hit(p.locator('[data-subchat-task='+id+']'));
    await p.locator('#subChatSend:enabled').waitFor();
  };
  const close=async()=>{
    if(touch)await p.locator('.drw-panel [data-drw-close]').first().tap();
    else await p.keyboard.press('Escape');
    await box.waitFor({state:'detached'});
  };
  const submit=()=>touch?send.tap():box.press('Enter');
  const checkFit=async()=>a.ok(await p.evaluate(()=>[
    document.documentElement,...document.querySelectorAll('.pj-subchat-section,#subChatHost,#subChatHead,#subChatMsgs,#subChatForm')
  ].every(el=>el.scrollWidth<=el.clientWidth+1)));
  await board();
  const ctx={a,p,box,msgs,submit,hit,chat,close,writes,board,read,checkFit,width,...data};
  try{
    for(const step of ['live','fork','focus','recovery','delivery']){
      await require('./project-mobile-parity-'+step+'.cjs')(ctx);
      console.log('PASS mobile project',step,width);
    }
    a.deepEqual((await(await server.api('overview')).json()).terms,[]);
  }finally{data.release()}
}
(async()=>{
  for(const width of [390,1280])await require('./phase-fixture.cjs')(seed,f=>check(f,width));
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
