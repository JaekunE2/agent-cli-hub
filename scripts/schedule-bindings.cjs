'use strict';
const glue=require('./schedule-bridge.cjs'),runs=require('./schedule-runs-bridge.cjs'),events=require('./schedule-events-bridge.cjs');
const removed=['chat-runner','app-outputs','app-archive','app-storage','result','app-failure','sources','account','delivery','agent-event','context','timing','links','retry','events','runs','store','api-view','api-input'];
exports.removed=removed.map(name=>'schedule-'+name+'.js');
exports.bind=(file,src)=>{
  const fields=file==='hub/schedule-fields.js';
  function swap(start,stop,next){
    const a=src.indexOf(start),b=src.indexOf(stop,a+1);
    if(a<0||b<0)throw Error('Unexpected schedule boundary '+start);
    src=src.slice(0,a)+next+'\n'+src.slice(b);
  }
  if(fields){
    swap('const { nextSlot }','const UUID','');
    swap('const isText =','function itemFor',`
      const nativeScheduler=require('../runtime/hub-native.node');
      const bridge=(${glue})(nativeScheduler,${runs},require,error,UUID);
      Object.assign(bridge,(${require('./schedule-store-bridge.cjs')})(nativeScheduler,bridge.call,require));
      Object.assign(bridge,(${require('./schedule-view-bridge.cjs')})(nativeScheduler,error,${require('../hub/schedule-api-view').appOutputView}));
      Object.assign(bridge,(${require('./schedule-input-bridge.cjs')})(nativeScheduler,error,require));
      bridge.pollEvents=(${events})(bridge,nativeScheduler);
      Object.assign(bridge,(${require('./schedule-session-bridge.cjs')})(bridge.call,require,error));
      bridge.completed=(${require('./schedule-completed-bridge.cjs')})(bridge.call,require);
      bridge.sources=(${require('./schedule-sources-bridge.cjs')})(nativeScheduler,bridge,require);
      bridge.runScheduledChat=(${require('./schedule-chat-bridge.cjs')})(bridge.call,error);
      bridge.outputs=(${require('./schedule-outputs-bridge.cjs')})(bridge);
      bridge.archive=(${require('./schedule-archive-bridge.cjs')})(bridge.call,require,nativeScheduler);
      bridge.scheduleContext=(target,projects)=>{
        const project=target.projectId?projects.list().find(p=>p.id===target.projectId):null;
        const result=bridge.call('context',{target,project});
        if(result.error)throw error('TARGET_MISSING',result.error);
        return {project,...result};
      };
      const {normalizeTrigger}=bridge;
      function fields(input,previous,now){
        const out=JSON.parse(nativeScheduler.scheduleFields(JSON.stringify({input,previous}),now));
        if(out.error)throw error(...out.error);
        return out.result;
      }
    `);
    return src+'\nObject.assign(module.exports,bridge);';
  }
  if(file!=='hub/schedules.js')return src;
  for(const id of removed)src=src.replace("require('./schedule-"+id+"')","require('./schedule-fields')");
  swap('    const due = [];','    for (const { item, slot, missedFrom }',`
    const items=data.schedules.map(({id,state,trigger,misfire,nextRunAt})=>({id,state,trigger,misfire,nextRunAt}));
    const changes=require('./schedule-fields').call('due',{items,now});
    for(const [i,next,last] of changes.updates){
      data.schedules[i].nextRunAt=next;
      if(last)data.schedules[i].lastConsumedAt=last;
    }
    const due=changes.due.map(([slot,_,i,from])=>({slot,item:data.schedules[i],missedFrom:from??undefined}));
  `);
  swap('    preview(trigger) {','    start() {',`
    preview(trigger){return require('./schedule-fields').call('preview',{trigger,now:clock.now()});},
  `);
  if(/require\('\.\/schedule-(timing|runs|retry|events|links|store)'\)/.test(src))throw Error('Legacy scheduler dependency');
  return src;
};
