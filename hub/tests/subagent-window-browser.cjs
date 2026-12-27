'use strict';
const assert=require('node:assert/strict');
require('./subagent-view-fixture')(async p=>{
  const snapshots=await p.evaluate(async()=>{
      const events=Array.from({length:100},(_,i)=>({type:'tool',id:'id'+i,tool:'Read',text:'value '+i+' '+'.'.repeat(250)}));
      let phase=0;
      const orig=window.api;
      window.api=async(path,opts)=>path.includes('subagent-detail')?
        {ok:true,status:'running',events:[...events],lastMessage:'tick'+phase,prompt:'review'}:orig(path,opts);
      const d=openSubagentViewerModal(new URLSearchParams({termId:'2'}),{id:'demo'});
      const wait=async()=>{
        for(let i=0;i<40;i++){
          if(d.querySelector('[data-ts-output]').textContent==='tick'+phase)return;
          await new Promise(r=>requestAnimationFrame(r));
        }
        throw Error('missed snapshot '+phase);
      };
      await wait();
      const kept=d.querySelectorAll('ol details')[40];
      kept.open=true;
      kept.querySelector('summary').focus();
      for(let i=100;i<105;i++){
        phase++;
        events.shift();
        events.push({type:'tool',id:'id'+i,tool:'Edit',text:'new '+i});
        d.dispatchEvent(new Event('hook-event'));
        await wait();
      }
      const report=()=>({rows:d.querySelectorAll('li').length,kept:kept.isConnected&&kept.open&&kept.contains(document.activeElement),last:d.querySelector('li:first-child pre').textContent.slice(0,15)});
      const rolled=report();
      events[99]={...events[99],text:'corrected'};
      phase++;
      d.dispatchEvent(new Event('hook-event'));
      await wait();
      const corrected=report();
      d.close();
      return [rolled,corrected];
    });
    console.log(snapshots);
    assert.deepEqual(snapshots,[{rows:100,kept:true,last:'new 104'},{rows:100,kept:true,last:'corrected'}]);
},390).catch(e=>{console.error(e);process.exitCode=1});
