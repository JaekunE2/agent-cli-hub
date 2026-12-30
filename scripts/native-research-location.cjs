'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-research-'));
const hub=path.join(home,'hub'),key=require('node:crypto').randomBytes(32).toString('hex');
function write(file,data){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify(data));
}
async function run(){
  fs.mkdirSync(hub);
  fs.writeFileSync(path.join(hub,'.token'),key);
  const plugin=path.join(hub,'plugins/research');
  const manifest={apiVersion:1,provides:{researchHarness:'${ROOT}'}};
  write(path.join(plugin,'plugin.json'),manifest);
  write(path.join(plugin,'settings.json'),{ROOT:path.join(home,'별도')});
  for(const name of ['별도','기존']){
    write(path.join(home,name,'config.json'),{projects_root:'./논문'});
    write(path.join(home,name,'논문/p1/research/state.json'),{project:name});
  }
  write(path.join(home,'research/p2/research/state.json'),{project:'기본'});
  const host=await require('./native-server-fixture.cjs')(hub,key,null,null,'research');
  try{
    const check=async name=>{
      const response=await host.api('research');
      a.equal(response.status,200);
      const {projects,readOnly}=await response.json();
      a(readOnly);
      a.deepEqual(projects.map(p=>p.name),[name]);
    };
    await check('별도');
    write(path.join(hub,'config.json'),{researchHarness:'../기존'});
    await check('기존');
    write(path.join(hub,'config.json'),{});
    write(path.join(plugin,'plugin.json'),{...manifest,apiVersion:99});
    await check('기본');
    console.log('PASS existing research registry, compatible provider and native fallback');
  }finally{await host.stop(true)}
}
run().finally(()=>fs.rmSync(home,{force:true,recursive:true})).catch(e=>{console.error(e);process.exitCode=1});
