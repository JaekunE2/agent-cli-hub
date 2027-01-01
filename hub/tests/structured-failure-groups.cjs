'use strict';
const a=require('node:assert/strict');
const state=require('./structured-failure-fixture.cjs')();
const run=require('./structured-failure-commands.cjs');
require('./phase-fixture.cjs')(state.seed,async ctx=>{
  a.equal((await run(ctx,state,1)).tools,undefined);
  a.equal(state.results[0].hint,'');
  a.equal((await ctx.post('local-llm/settings',{action:'repeat-tool-reminder',enabled:true})).status,200);
  const {id,tools}=await run(ctx,state,11);
  const {clusters}=tools;
  a.equal(tools.reminders,3);
  a.equal(tools.failureGroups,6);
  a.equal(clusters.length,6);
  a.deepEqual(Object.fromEntries(clusters.map(g=>[g.kind||'generic',g.count])),{
    compiler:8,dependency:2,link:1,configuration:1,build:1,generic:1});
  a.equal(new Set(clusters.map(g=>g.key)).size,6);
  for(const g of clusters){
    a.match(g.key,/^[a-f0-9]{64}$/);
    a.deepEqual(Object.keys(g).sort(),g.kind?['count','key','kind']:['count','key']);
  }
  state.results.forEach(({hint},index)=>{
    if([3,5,8].includes(index+1)){
      a.ok(hint.startsWith('[failure-mender] Failure '+clusters[0].key.slice(0,12)+' recurred '+(index+1)+' times.'));
    }else a.equal(hint,'');
  });
  a.equal((await ctx.post('local-llm/settings',{action:'repeat-tool-reminder',enabled:false})).status,200);
  a.equal((await run(ctx,state,1)).tools,undefined);
  a.equal(state.results[0].hint,'');
  console.log('PASS K9 off/on/off, 11 approved commands when enabled, 6 groups, shared thresholds 3/5/8, redacted diagnostics');
  for(const width of [1280,390])await require('./structured-failure-render.cjs')(ctx.open,width,id,clusters);
}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1}).finally(()=>state.fake.close());
