'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-isolate-'));
const key=randomUUID(),work=path.join(dir,'repo'),sub=path.join(work,'sub dir');
const git=(...args)=>execFileSync('git',['-c','core.hooksPath=NUL',...args],{cwd:work,windowsHide:true,
  encoding:'utf8',env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,HOME:dir,USERPROFILE:dir}}).trim();
let relay;
async function run(cases){
  fs.mkdirSync(sub,{recursive:true});
  fs.mkdirSync(dir+'/data');fs.writeFileSync(dir+'/.token',key);
  const item=path.join(sub,'note.md');
  fs.writeFileSync(item,'original');
  git('init','-q');git('add','.');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture');
  fs.writeFileSync(item,'local changes');
  // Keep the source alive through Git and relay checks, including under build load.
  const stub="setInterval(()=>{if(require('fs').existsSync(process.argv[1]))process.exit(0)},100);setTimeout(()=>process.exit(2),90000)";
  fs.writeFileSync(dir+'/claude.cmd','@echo off\r\n"'+process.execPath+'" -e "'+stub+'" "%~dp0fixture-complete"\r\n');
  cases.seed?.({dir,work,sub});
  if(cases.relay)relay=await require('./native-session-isolation-relay.cjs')(dir);
  let h;
  const old=process.env.PATH;
  try{
    const bin=path.dirname(execFileSync('where.exe',['git.exe'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/)[0]);
    process.env.PATH=dir+';'+bin;
    process.env.CCD_NATIVE_RELAY=relay?'1':'0';process.env.CCD_USAGE_DIR=dir+'/ai-usage';
    h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  }finally{process.env.PATH=old}
  const post=async(b,status=200)=>{
    const r=await h.api('term/new',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({kind:'claude',...b})});
    const t=await r.json();
    a.equal(r.status,status,t.code||t.error);return t;
  };
  try{await cases({dir,sub,work,git,post,h,key,relay:relay?.request})}
  finally{
    fs.writeFileSync(dir+'/fixture-complete','');
    for(let i=0;i<200;i++){
      const {terms}=await(await h.api('overview')).json();
      if(terms.every(t=>t.exited!==null))break;
      await new Promise(r=>setTimeout(r,75));
    }
    await h.stop(true);
  }
}
module.exports=cases=>run(cases).catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{relay?.close();fs.rmSync(dir,{recursive:true,force:true})});
if(require.main===module)module.exports(require('./native-session-isolation-cases.cjs'));
