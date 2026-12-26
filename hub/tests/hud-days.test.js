'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const daily=require('../hud-days');
const brief=require('../hud-brief');
const midnight=Date.parse('2026-12-25T15:00:00Z');
const now=midnight+100;
const row=(at,state,extra={})=>({at,state,title:'private',path:'private',...extra});

test('Korean midnight and check failures, no free text or future activity',()=>{
  const data=daily({local:true,rows:[
    row(midnight-1,'succeeded'),row(midnight,'ok'),row(now,'succeeded',{check:'fail'}),
    row(now,'pinned',{result:true}),row(now,'skipped'),row(now+1,'failed'),row(now-2*86400000,'ok')
  ]},now);
  assert.deepEqual(data.today,{date:'2026-12-26',partial:false,total:4,ok:1,issue:1,outputs:1,skipped:1});
  assert.equal(data.yesterday.ok,1);
  assert.equal(data.yesterday.date,'2026-12-25');
  assert.doesNotMatch(JSON.stringify(data),/private/);
});
test('truncation is per day and missing history stays unknown',()=>{
  const sample=at=>daily({local:true,limited:true,rows:[row(at,'succeeded')]},now);
  assert(!sample(midnight-1).today.partial);
  assert(sample(midnight-1).yesterday.partial);
  assert(sample(now).today.partial);
  assert(sample(now).yesterday.partial);
  assert(!sample(midnight-86400001).yesterday.partial);
  assert.equal(daily({rows:[]},now),undefined);
});
test('one fresh history read across Seoul midnight, without relabeling stale rows',async()=>{
  const clock=Date.now;
  const live={terms:[{exited:null,status:'busy'}],attention:[],activeApiChats:[]};
  const history={local:true,rows:[row(midnight-1000,'ok')]};
  try{
    for(const mode of ['fresh','historyOnly','slow','back','offline','missing']){
      let count=0,now=midnight-500;
      Date.now=()=>now;
      const data=await brief.read(async p=>{
        if(p==='/api/overview'){
          now=mode==='back'?midnight-1000:mode==='slow'?midnight+3000:midnight+1;
          if(mode==='historyOnly')throw Error('offline');
          return live;
        }
        if(p!=='/api/work-summary')throw Error('unexpected lookup');
        if(++count===1)return mode==='missing'?null:history;
        if(mode==='offline')throw Error('history unavailable');
        return {...history,rows:[...history.rows,{at:midnight,state:'failed'}]};
      });
      assert.equal(count,['slow','back','missing'].includes(mode)?1:2);
      if(mode==='fresh'||mode==='historyOnly'){
        assert.equal(data.days.today.date,'2026-12-26');
        assert.equal(data.days.today.issue,1);
        assert.equal(data.days.today.ok,0);
        assert.equal(data.days.yesterday.ok,1);
      }else assert.equal(data.days,undefined);
      if(mode==='historyOnly')assert.equal(data.liveUnavailable,true);
      else assert.equal(data.counts.busy,1);
    }
  }finally{Date.now=clock}
});

test('a timeout before Korean midnight dates a successful retry by the new read',async()=>{
  const clock=Date.now;
  let now=midnight-1000,reads=0;
  try{
    Date.now=()=>now;
    const data=await brief.readLocal(async path=>{
      if(path==='/api/overview')return {terms:[],attention:[],activeApiChats:[]};
      assert.equal(path,'/api/work-summary');
      if(++reads===1){
        now=midnight+3000;
        throw Object.assign(Error('timeout'),{name:'TimeoutError'});
      }
      return {local:true,rows:[row(midnight-2000,'ok'),row(midnight+1,'failed')]};
    });
    assert.equal(reads,2);
    assert.equal(data.days.today.date,'2026-12-26');
    assert.equal(data.days.today.ok,0);
    assert.equal(data.days.today.issue,1);
    assert.equal(data.days.yesterday.ok,1);
  }finally{Date.now=clock}
});

test('history outage still allows live work',async()=>{
  const api=async p=>{
    if(p==='/api/overview')return {terms:[],attention:[],activeApiChats:[]};
    throw Error('offline');
  };
  const data=await brief.read(api);
  assert.equal(data.days,undefined);
  assert.equal(data.counts.busy,0);
});
