'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summary } = require('../work-summary');

test('timeline deduplicates scheduled app runs, hides private data and suggests manual repeats once', () => {
  const now=Date.now(), iso=new Date(now-1000).toISOString();
  const app={ id:'a', name:'A', actions:[{id:'daily',label:'Daily'}] };
  const scheduled={id:'x',scheduleId:'s',status:'succeeded',finishedAt:iso,
    targetSnapshot:{appId:'a',actionId:'collect'},outputSummary:'private'};
  const schedules={schedules:[{id:'s',name:'Collect',target:scheduled.targetSnapshot}],runs:[scheduled]};
  const manual=id=>({runId:id,status:'ok',actionId:'daily',startedAt:iso,stdout:'private'});
  const apps={
    loadStore:()=>({apps:[app]}),scheduleApps:()=>[app],
    loadRuns:()=>({a:['run-a','run-b','run-c','x'].map(manual).concat({...manual('old'),scheduled:true})}),
    scheduleOutputs:()=>new Map([['x','private']]),
  };
  const hub={appsMod:()=>apps,projects:{
    hidden:()=>new Set(['hidden']),
    list:()=>[{id:'p',tasks:[{id:'t',title:'task'}]}],
    attempts:()=>[{taskId:'t',startedAt:now-1,agent:'agy'}]},
    artifacts:{pinned:()=>[{id:'pinned',title:'image',at:now-50},{id:'hidden',title:'private',at:now}]}};
  const view=summary(hub,schedules,true,now);
  assert.equal(view.rows.length,6);
  assert.equal(view.rows[0].action,'task');
  assert.equal(view.rows.filter(r=>r.result).length,2);
  assert.equal(view.suggestions[0].count,3);
  assert.doesNotMatch(JSON.stringify(view),/private/);
  const remote=summary(hub,schedules,false,now);
  assert.equal(remote.rows.length,1);
  assert.equal(remote.rows[0].result,undefined);
  assert.deepEqual(remote.suggestions,[]);
  schedules.schedules.push({state:'paused',target:{appId:'a',actionId:'daily'}});
  assert.deepEqual(summary(hub,schedules,true,now).suggestions,[]);
});

test('legacy projects keep version dates without inferring deployment or execution', () => {
  const rows=[];
  const version={number:'1.2',createdAt:100,completedCommit:''};
  const project={id:'p',name:'Demo',updatedAt:120,tasks:[],versions:[version]};
  const hub={projects:{hidden:()=>new Set(),list:()=>[project],attempts:()=>[]},artifacts:{pinned:()=>[]}};
  require('../work-projects')(hub,r=>rows.push(r));
  assert.deepEqual(rows.map(r=>[r.at,r.state]),[[120,'projectUpdated'],[100,'versionCreated']]);
});
