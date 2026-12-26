'use strict';
const assert=require('node:assert/strict');
require('./window-pane-fixture')(async(p,log,open)=>{
  log.terms=Array.from({length:9},(_,i)=>({id:String(i+31),cwd:'D:/shared',startedAt:900+i,exited:null,title:'Preview '+(i+1)}));
  const created=[],closed=[];
  p.on('websocket',s=>{
    const q=new URL(s.url()).searchParams;
    if(q.get('preview')!=='1')return;
    const id=q.get('id');
    created.push(id);
    s.on('close',()=>closed.push(id));
  });
  const visible=hidden=>p.evaluate(h=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:h});
    document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  const count=async (items,n)=>{
    for(let i=0;i<50&&items.length<n;i++)await p.waitForTimeout(50);
    assert.equal(items.length,n);
  };
  await open();
  await count(created,2);
  assert.deepEqual(created.sort(),['31','32']);
  assert.equal(log.shots.length,0);
  log.terms[0].title='Renamed';
  await p.locator('[data-w-refresh]').click();
  await p.waitForFunction(()=>!document.querySelector('[data-w-refresh]').hasAttribute('aria-busy'));
  assert.deepEqual(closed,[]);
  await visible(true);
  await count(closed,2);
  await visible(false);
  await count(created,4);
  await p.locator('#bar [data-dock-toggle="chat"]').click();
  await count(closed,4);
  assert.deepEqual(closed.sort(),created.sort());
  assert.deepEqual(log.writes,[]);
  assert.deepEqual(log.shots,[]);
  console.log('PASS visible terminal mirrors, hide, resume, leave, no window actions');
}).catch(e=>{console.error(e);process.exitCode=1});
