'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,h,id,meta,wait,row,spawn,post})=>{
  const sid=meta.sessionId,file=dir+'/data/term-events.json';
  const legacy=JSON.stringify({events:[{termId:id,sessionId:sid,ts:new Date().toISOString(),role:'user',
    kind:'selection',text:'✓ [터미널 선택] 2. private selection'}]});
  fs.writeFileSync(file,legacy,{flag:'wx'});
  const view=async()=>(await(await h.api('overview')).json()).terms.find(t=>t.id===id);
  const chat=async()=>(await(await h.api('transcript?id='+sid)).json());
  const script="console.log('gpt-5.3 high · workspace-write');setTimeout(()=>console.log('Model changed to gpt-5.4'),2850);setTimeout(()=>{},4600)";
  const {startedAt}=await spawn(meta,script);
  try{
    await wait(async()=> (await view())?.model==='gpt-5.3');
    const initial=await chat();
    a.equal(initial.messages[0].terminalEvents[0].text,'2번 선택');
    a.equal(initial.messages[0].text,'test');
    await wait(async()=> (await view())?.model==='gpt-5.4');
    a.equal((await view())._terminalEvents,undefined);
    await wait(async()=> (await chat()).messages[0].terminalEvents?.length===2);
    const current=await chat(),events=current.messages[0].terminalEvents;
    a.equal(current.total,initial.total);a.notEqual(current.etag,initial.etag);
    a.equal(events[1].textEn,'Model gpt-5.4');a.doesNotMatch(JSON.stringify(events),/private selection/);
    a.equal(fs.readFileSync(file,'utf8'),legacy);
    console.log('PASS observed model, bounded terminal details, legacy read and stable source offsets');
  }finally{
    await wait(async()=> (await row())?.exited===0);
    await post('cleanup',{id,startedAt,cleanup:'exited'});
  }
};
