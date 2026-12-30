'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
module.exports=async({h,dir,key},only=[])=>{
  const cwd=dir+'\\action example',name='action-test',file=dir+'/data/apps.json';
  const saved=[file,dir+'/data/app-runs.json',dir+'/artifacts-store.json',dir+'/data/local-llm-servers.json'].map(path=>
    [path,fs.existsSync(path)?fs.readFileSync(path):null]);
  fs.mkdirSync(cwd);fs.mkdirSync(cwd+'/out');
  const api=async(path='',body,status=200,headers={})=>{
    const r=await h.api('apps/'+name+path,{method:body?'POST':'GET',headers:{
      'x-token':key,'content-type':'application/json',...headers},body:JSON.stringify(body)});
    a.equal(r.status,status,path);
    const raw=await r.text();
    a.ok(!raw.includes(key)&&!raw.includes('redact-me-sample'));
    return JSON.parse(raw);
  };
  const run=async(actionId,params)=> (await api('/run',{actionId,params})).run;
  const done=async task=>{
    for(let i=0;i<125;i++){
      const {run}=await api('/runs/'+task.runId);
      if(run.status!=='running')return run;
      await pause(40);
    }
    throw Error('App did not finish '+task.actionId);
  };
  const app={id:name,name:'Action',type:'report',cwd,outputs:{viewDir:'out'},
    session:{autoMatchCwd:true},env:{},settings:[],actions:[]};
  const write=()=>fs.writeFileSync(file,JSON.stringify({apps:[app]}));
  const f={api,h,key,app,cwd,dir,run,done,write,pause};
  try{
    const cases=['command','account','model','terminal'];
    a.ok(only.every(name=>cases.includes(name)),'Unknown app check');
    for(const name of cases){
      if(only.length&&!only.includes(name))continue;
      if(name==='terminal'&&!fs.existsSync(cwd+'/out/sample.html'))fs.writeFileSync(cwd+'/out/sample.html','hello');
      await require('./native-action-'+name+'.cjs')(f);
    }
  }finally{
    for(const [path,bytes] of saved){
      if(bytes===null)fs.rmSync(path,{force:true});else fs.writeFileSync(path,bytes);
    }
  }
};
