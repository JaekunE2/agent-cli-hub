'use strict';
const path=require('node:path');
const {targets,snapshot}=require('./skill-snapshot');
const cache=require('./skill-cache');
const {readJsonSafe,writeJsonAtomic}=require('./vault-formats');
const last=vault=>path.join(cache.dir(vault),'last.json');
module.exports=function batch(vault,evaluate=require('./vault-skill-check').evaluate){
  let current,root;
  async function run(job,skills,dir){
    const tasks=[];
    for(const {name} of skills){
      try{
        const ids=await targets(dir,name);
        if(!ids.length)throw Error();
        for(const id of ids)tasks.push({id,group:name,name:path.basename(id)});
      }catch{tasks.push({group:name,name});}
    }
    job.total=tasks.length;
    for(const {id,group,name} of tasks){
      const enabled=()=>{
        if(vault.isSkillEnabled)return vault.getVaultDir()===root && vault.isSkillEnabled(group);
        const state=vault.getState();
        return state.vaultDir===root && state.skills.some(s=>s.name===group&&s.enabled===true);
      };
      if(!enabled()){job.total--;continue;}
      job.current=name;
      const row={group,name};
      try{
        if(!id)throw Error('SKILL.md 또는 폴더를 확인하세요.');
        const source=await snapshot(path.join(dir,id));
        const old=cache.read(root,id);
        if(!enabled()){job.total--;continue;}
        if(old?.hash===source.hash && old.check){
          Object.assign(row,old,{skipped:true});
        }else{
          const result=await evaluate(name,source);
          if(!enabled()){job.total--;continue;}
          Object.assign(row,cache.save(root,id,source.hash,result));
        }
      }catch(e){
        row.error=e.code||e instanceof SyntaxError?'파일 또는 검사기 오류':e.message;
      }
      job.rows.push(row);
    }
    job.current='';
    job.finished=Date.now();
    writeJsonAtomic(last(root),{...job,running:false});
  }
  return {
    busy:()=>!!current?.running,
    start(){
      if(current?.running)return current;
      const {vaultDir,skills}=vault.getState();
      root=vaultDir;
      const job=current={running:true,total:0,rows:[],started:Date.now()};
      run(job,skills.filter(s=>s.enabled===true),path.join(root,'skills')).catch(()=>{
        job.error='일괄 검사 결과를 저장하지 못했습니다.';
      }).finally(()=>{job.running=false;});
      return job;
    },
    status(){
      const dir=vault.getVaultDir?.()||vault.getState().vaultDir;
      if(current&&dir===root)return current;
      const saved=readJsonSafe(last(dir));
      return saved?{...saved,running:false}:null;
    }
  };
};
