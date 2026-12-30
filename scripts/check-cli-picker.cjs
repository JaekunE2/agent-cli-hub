'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'picker-local-'));
Object.assign(process.env,{USERPROFILE:dir,HOME:dir,LOCALAPPDATA:dir,APPDATA:dir,CODEX_HOME:path.join(dir,'.codex')});
const {SearchIndex}=require('../hub/searchindex');
const {createAccountSwitchService}=require('../hub/account-switch');
async function run(){
  class Isolated extends SearchIndex{load(){}}
  const index=new Isolated(dir,path.join(dir,'.codex'),[]);
  const id=require('node:crypto').randomUUID();
  const folder=path.join(dir,'.claude','projects','mock');
  fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,id+'.jsonl');
  const say=(model,extra)=>JSON.stringify({type:'assistant',message:{model,content:[{type:'text',text:'test'}]},...extra})+'\n';
  fs.writeFileSync(file,say('claude-mock-1')+say('claude-hidden',{isSidechain:true})+say('invalid'));
  await index.updateFile(file);
  const service=createAccountSwitchService({index,baseDir:dir,agyEnabled:false,config:{},CA:{}});
  const reads=[];
  const read=fs.readFileSync;
  fs.readFileSync=function(p,...args){
    if(String(p).endsWith('.jsonl'))reads.push(p);
    return read(p,...args);
  };
  try{
    for(let i=0;i<3;i++){
      const models=service.projectCliOptions().claude.models.map(m=>m.id);
      assert.ok(models.includes('claude-mock-1'));
      assert.ok(!models.includes('claude-hidden')&&!models.includes('invalid'));
    }
  }finally{fs.readFileSync=read;}
  assert.equal(reads.length,0);
  console.log('PASS repeated model picker with zero reads from Claude transcripts');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
