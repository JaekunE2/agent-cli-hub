'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const wait=async fn=>{
  for(let n=0;n<140;n++){
    if(await fn())return;
    await new Promise(r=>setTimeout(r,80));
  }
  throw Error('Fixture state not reached');
};
const run=async dir=>{
  const key=randomUUID(),old=process.env.PATH;
  const home=fs.mkdtempSync(path.join(dir,'native-ui-'));
  const {dir:repo}=await require('./native-git-sample.cjs')({cwd:home},true);
  const cwd=path.join(repo,'folder');
  const git=execFileSync('where.exe',['git.exe'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/)[0];
  a.equal(path.basename(git).toLowerCase(),'git.exe');
  fs.copyFileSync(path.join(__dirname,'native-project-diff-cli.cjs'),path.join(dir,'agent.cjs'));
  const cli='%~dp0agent.cjs';
  fs.writeFileSync(path.join(dir,'codex.cmd'),'@echo off\r\n"'+process.execPath+'" "'+cli+'" 2> "%~dp0mock.err"\r\n');
  fs.writeFileSync(path.join(dir,'.token'),key);
  fs.mkdirSync(path.join(dir,'data'));
  fs.mkdirSync(path.join(dir,'.codex','sessions'),{recursive:true});
  const begin=async()=>{
    try{
      process.env.PATH=dir+path.delimiter+path.dirname(git);
      process.env.CCD_NATIVE_RELAY='0';
      process.env.CCD_USAGE_DIR=dir+'/ai-usage';
      return await require('./native-server-fixture.cjs')(dir,key,null,null,true);
    }finally{process.env.PATH=old}
  };
  const host=await begin();
  try{
    await require('./native-project-diff-case.cjs')({dir,cwd,repo,key,wait,host});
  }finally{
    fs.writeFileSync(path.join(dir,'mock-complete'),'');
    try{await wait(async()=>!(await (await host.api('overview')).json()).terms.some(t=>t.exited===null))}
    finally{await host.stop(true)}
  }
};
const tmp=fs.realpathSync.native(require('node:os').tmpdir());
const dir=fs.mkdtempSync(path.join(tmp,'native-launch-'));
run(dir).catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{
  a.equal(path.dirname(fs.realpathSync.native(dir)),tmp);
  a.match(path.basename(dir),/^native-launch-[a-z0-9]+$/i);
  fs.rmSync(dir,{recursive:true,force:true});
});
