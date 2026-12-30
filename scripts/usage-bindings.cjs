'use strict';
module.exports=source=>{
  const init="const health = require('./usage-health')(USAGE_URL);";
  const begin=source.indexOf('async function aiUsage('),end=source.indexOf('// The usage server has no supervisor',begin);
  if(!source.includes(init)||begin<0||end<0)throw Error('Unexpected usage service');
  const out=(source.slice(0,begin)+`async function aiUsage(force,autoStart=true){
    const epoch=usageEpoch;
    const {at,data,refused}=JSON.parse(await usageClient.report(!!force));
    if(epoch!==usageEpoch)return {available:false,error:'Account list changed'};
    if(at)usageCache={at,data};
    if(autoStart&&refused)restartUsageServer();
    return data;
  }
  `+source.slice(end))
    .replace(init,`const usageClient=new (require('../runtime/hub-native.node').UsageClient)(USAGE_URL);
  let usageEpoch=0,currentHealth={state:'checking',ok:false};
  function invalidateUsage(){
    usageEpoch++;
    usageClient.clear();
    usageCache={at:0,data:null};
  }
  const health={current:()=>currentHealth,async check(force=false){
    currentHealth=JSON.parse(await usageClient.check(!!force));
    return currentHealth.ok;
  }};`)
    .replace(/const localUsage = .*test\(USAGE_URL\);/,'const localUsage = usageClient.local();')
    .replace(/(?<!let )usageCache = \{ at: 0, data: null \};/g,'invalidateUsage();')
    .replace('usageHealth:health.current','usageClient, usageHealth:health.current');
  if(!out.includes('usageClient.local()')||!out.includes('usageClient, usageHealth:')||
    out.split('invalidateUsage();').length!==3)throw Error('Incomplete usage migration');
  return out;
};
