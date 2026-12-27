'use strict';
const assert=require('node:assert/strict');
require('./subagent-view-fixture')(async p=>{
  const result=await p.evaluate(async()=>{
    const real=window.api,requests=[];
    const tick=()=>new Promise(r=>requestAnimationFrame(r));
    const tool={id:'test',type:'tool',tool:'Read',text:'test',ts:Date.now()};
    let cancelled=false;
    window.api=async(path,opts)=>{
      if(!path.includes('subagent-detail'))return real(path,opts);
      const q=new URL(path,location.href).searchParams;
      requests.push([q.get('rows'),q.get('revision'),q.get('expectedStartedAt')]);
      const full={rowRevision:'a',revision:'first',events:[tool],status:'done',prompt:'long '.repeat(180),lastMessage:'one'};
      switch(requests.length){
        case 1:return full;
        case 2:return {unchanged:true,revision:'first'};
        case 3:return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>{cancelled=true;reject(opts.signal.reason)}));
        case 4:return {...full,rowBase:'a',rowRevision:'b',revision:'second',
          events:[0,{id:'test',type:'result',text:'ok'}],lastMessage:'two'};
        case 5:return {...full,rowBase:'invalid',events:[99]};
        default:return {...full,lastMessage:'restored'};
      }
    };
    const d=openSubagentViewerModal(subagentQuery({termId:'2'}),{id:'demo'});
    await tick();
    const body=d.querySelector('.ts-detail-body');
    const mutations=[];
    const observer=new MutationObserver(changes=>mutations.push(...changes));
    observer.observe(body,{subtree:true,characterData:true,attributes:true,childList:true});
    const update=()=>d.dispatchEvent(new Event('hook-event'));
    const hide=async value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
      await tick();
    };
    update();await tick();observer.disconnect();
    update();await hide(true);update();await tick();
    await hide(false);
    const label=d.querySelector('li')?.textContent;
    update();await tick();
    const output=d.querySelector('[data-ts-output]').textContent;
    const fit=body.clientWidth>=body.scrollWidth&&!d.querySelector('[data-ts-instruction]').open;
    d.close();
    return {requests,cancelled,mutations:mutations.length,label,output,fit};
  });
  assert.equal(result.cancelled,true);
  assert.equal(result.mutations,0);
  assert.match(result.label,/결과 · Read/);
  assert.equal(result.output,'restored');
  assert.ok(result.fit);
  assert.deepEqual(result.requests,['new','a','a','a','b',null].map((k,i)=>[k,i===0||i===5?null:i===4?'second':'first','1000']));
  console.log('PASS snapshot reuse, background abort, resume, full recovery and narrow layout');
}).catch(e=>{console.error(e);process.exitCode=1});
