'use strict';
const assert=require('node:assert/strict');
require('./subagent-view-fixture')(async p=>{
  const {seen,active,requests}=await p.evaluate(async()=>{
    const original=window.api;
    let pending, inFlight=0, active=0, requests=0;
    window.api=(path,options)=>{
      if(!path.includes('subagent-detail'))return original(path,options);
      requests++;
      active=Math.max(active,++inFlight);
      return new Promise(resolve=>{
        pending=n=>{
          inFlight--;
          resolve({ok:true,status:'running',events:[],lastMessage:'event-'+n});
        };
      });
    };
    const d=openSubagentViewerModal(subagentQuery({termId:'2'}),{id:'demo'});
    const frame=()=>new Promise(r=>requestAnimationFrame(r));
    const current=()=>d.querySelector('[data-ts-output]').textContent;
    const seen=[];
    for(let i=0;i<8;i++){
      for(let j=0;j<5;j++) d.dispatchEvent(new Event('hook-event'));
      pending(i);
      await frame();
      seen.push(current());
    }
    pending(8);await frame();
    seen.push(current());
    d.close();
    return {seen,active,requests};
  });
  console.log({seen,active,requests});
  assert.equal(active,1);
  assert.equal(requests,9);
  assert.notEqual(seen[0],'event-0');
  assert.equal(seen[3],'event-3');
  assert.equal(seen[7],'event-7');
  assert.equal(seen[8],'event-8');
}).catch(e=>{console.error(e);process.exitCode=1});
