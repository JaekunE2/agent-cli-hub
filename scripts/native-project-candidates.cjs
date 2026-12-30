'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async fixture=>{
  const {cwd,host,key,get}=fixture;
  const {id,dir,file,git,write}=await require('./native-git-sample.cjs')(fixture);
  a.equal(path.dirname(fs.realpathSync.native(dir)),cwd);
  write(file,'old\n');
  write('index.html','<!doctype html><title>fixture</title><p>ready</p>');
  write('works.test.cjs',"require('node:test')('check',()=>require('node:assert')(require('./example.cjs') > 1));\n");
  git('add','--',file,'index.html','works.test.cjs');
  git('commit','-qm','test');
  for(const name of ['new.txt','binary.bin','.env'])fs.unlinkSync(path.join(dir,name));
  const head=git('rev-parse','HEAD'),ref=git('symbolic-ref','HEAD');
  const data=cwd+'/data/projects.json',raw=JSON.parse(fs.readFileSync(data)),p=raw.projects.find(v=>v.id===id);
  const t={id:'a',title:'계산',stage:'planned',after:[],writePaths:['example.cjs','sample.json','index.html']};
  const save=()=>{p.tasks=[t];p.revision++;fs.writeFileSync(data,JSON.stringify(raw))};
  save();
  const route='projects/candidates?'+new URLSearchParams({project:id,task:t.id});
  const api=async(b,status=200,q='')=>{
    const r=await host.api(route+q,{method:b?'POST':'GET',headers:{'x-token':key,
      ...(b?{'content-type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});
    const v=await r.json();a.equal(r.status,status,(v.error||'')+' '+r.status+' '+b?.action);return v;
  };
  const remote=(b,role='full')=>get('/api/'+route,{},b?'POST':'GET',role,b?Buffer.from(JSON.stringify(b)).toString('base64'):'');
  const wait=async()=>{
    for(let i=0;i<160;i++){
      await new Promise(r=>setTimeout(r,380));
      const {run}=await api();
      if(run.state==='done')return run;
      a.equal(run.state,'running',JSON.stringify(run));
    }
    throw Error('comparison timeout '+JSON.stringify((await api()).run));
  };
  const controls={api,wait,remote,git,write,ref,head,save,t,dir,cwd,id,host,key};
  await require('./native-project-candidate-model.cjs')(controls);
};
