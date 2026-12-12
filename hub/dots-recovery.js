'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');

module.exports=hub=>{
  const file=path.join(hub.baseDir,'data','dots-recovery.json');
  const target={appId:'dots-relay',actionId:'start'};
  const read=()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))||{};}catch{return {};}};
  function save(data){
    fs.writeFileSync(file+'.tmp',JSON.stringify(data));
    fs.renameSync(file+'.tmp',file);
  }
  function signature() {
    const {app,action}=hub.appsMod().scheduleAction(target);
    if(action.kind!=='command'||action.cmd!=='node launch.js')throw Error('릴레이 시작 명령을 확인하세요.');
    return createHash('sha256').update(JSON.stringify([app,hub.dots.relayTargetKey()])).digest('hex');
  }
  function status(){
    const {key,at}=read();
    if(!key)return {enabled:false};
    let changed=true;
    try{changed=signature()!==key;}catch{}
    return {enabled:true,changed,at};
  }
  function configure(enabled){
    if(typeof enabled!=='boolean')throw Error('자동 복구 설정을 확인하세요.');
    save(enabled?{key:signature(),at:read().at}:{});
    return status();
  }
  async function recover(run){
    const {key,at}=read();
    if(!key||Date.now()-at<1800000||run?.actionId!=='start'||run.status!=='ok')return;
    const apps=hub.appsMod();
    if(apps.latestRun(target.appId)?.runId!==run.runId||apps.scheduleAction(target).busy||signature()!==key)return;
    save({key,at:Date.now()});
    await apps.appScheduleRunner.start({target,runId:randomUUID(),timeoutSec:30});
  }
  return {status,configure,recover};
};
