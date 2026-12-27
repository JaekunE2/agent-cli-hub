'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createSessionRoutes}=require('../routes-sessions');
const {createDirectCallHistory}=require('../direct-call-history');

module.exports=function fixture(initialKey){
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-direct-poll-'));
  const id='aaaaaaaa-bbbb-cccc-dddd-000000000002';
  const doc={agent:'claude',msgs:Array.from({length:120},(_,i)=>({role:'assistant',text:i+'가'.repeat(500)}))};
  const job={id:'live',historyKey:initialKey || id,status:'running',reply:'시작'};
  const jobs=new Map([[job.id,job]]);
  const hub={baseDir,terms:new Map(),_sidechatJobs:jobs,sessionDisplayTitle:()=> 'Fixture',
    index:{get:()=>doc,updateFile:async()=>{}},projects:{hidden:()=>new Set()},validSessionId:v=>v===id,
    conversationBranches:{resolveLinks(){},getMsgEdits:()=>({}),rev:()=>0,lineageFor:()=>({})}};
  const {handleSessionRoutes}=createSessionRoutes(hub);
  const history=createDirectCallHistory(baseDir,()=>jobs);
  const live={id:'dc-active',jobId:job.id,ts:Date.now(),afterIndex:119,status:'running',agent:'agy',question:'검토'};
  history.save(job.historyKey,live);
  async function read(query,route='/api/transcript'){
    const url=new URL(route,'http://localhost');
    url.search=new URLSearchParams(query);
    let result;
    await handleSessionRoutes(url.pathname,url,{method:'GET'},{},async()=>({}),
      (_,code,out)=>{assert.equal(code,200);result=out},()=>true);
    return result;
  }
  return {id,doc,live,history,jobs,job,read,close(){
    assert.equal(path.dirname(path.resolve(baseDir)),path.resolve(os.tmpdir()));
    fs.rmSync(baseDir,{recursive:true,force:true});
  }};
};
