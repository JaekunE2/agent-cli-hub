'use strict';
const fs=require('node:fs');

exports.cli=(dir,name,log,ms=1600)=>{
  fs.writeFileSync(dir+'/'+name+'.cmd','@echo off\r\necho %ACH_TERM_ID% %* >> '+log+'\r\n"'+process.execPath+
    '" -e "console.log(\'> \');setTimeout(()=>{},'+ms+')"\r\n');
};

exports.seed=({dir,work,sid,key})=>{
  fs.mkdirSync(work);fs.mkdirSync(dir+'/data');fs.mkdirSync(dir+'/.codex/sessions',{recursive:true});
  fs.writeFileSync(dir+'/.token',key,{flag:'wx'});
  const record=dir+'/.codex/sessions/rollout-'+sid+'.jsonl';
  const data=JSON.stringify({type:'session_meta',payload:{id:sid,cwd:work}})+'\n'+
    JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),payload:{type:'message',role:'user',content:[{type:'input_text',text:'test'}]}})+'\n';
  fs.writeFileSync(record,data);
  exports.cli(dir,'codex','resume.log');
  return {record,data};
};
