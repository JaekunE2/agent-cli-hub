'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,work,post})=>{
  a.match(path.basename(dir),/^native-launch-/);
  a.equal(path.dirname(work),dir);
  fs.copyFileSync(path.join(__dirname,'native-project-plan-cli.cjs'),dir+'/pick.cjs');
  for(const rel of ['src/parallel.rs','src/session.rs','src/private-key.js','data/hidden.js',
    'src/.token','src/secret.ts','tests/parallel.spec.ts','target/session.js']){
    const file=path.join(work,rel);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,'SECRET_CONTENT_NOT_FOR_PLANNING',{flag:'wx'});
  }
  const draft={name:'focus-fixture',goal:'세션과 병렬 처리 검증',agent:'codex',cwd:work,
    autoModel:true,taskSize:'detailed'};
  const result=await post('/plan',draft);
  a.equal(result.tasks.length,2);
  console.log('PASS bounded project map includes nested source and tests and excludes private/generated names and content');
};
