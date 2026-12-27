'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {plan,settings}=require('../preview-plan');
test('suggests a real entry, keeps test settings local and protects Hub variables',async t=>{
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-preview-plan-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const write=(name,data)=>fs.writeFileSync(path.join(cwd,name),JSON.stringify(data));
  write('app.mjs',{});
  assert.deepEqual(await plan(cwd),{entry:'app.mjs',dynamic:true,prepare:false});
  for(const name of ['package.json','package-lock.json','index.html'])write(name,{});
  assert.deepEqual(await plan(cwd),{entry:'index.html',dynamic:false,prepare:true});
  const save=data=>write('.hub-preview.json',data);
  save({entry:'web/app.cjs',env:{APP_STAGE:'test'}});
  assert.deepEqual(await plan(cwd),{entry:'web/app.cjs',dynamic:true,prepare:true});
  assert.deepEqual((await settings(cwd)).env,{APP_STAGE:'test'});
  for(const data of [{entry:'../bad.js'},{entry:'C:/bad.js'},{command:'run'},
    {env:{APP_STAGE:'\n'}},{env:{NODE_OPTIONS:'x'}},{env:{PORT:'7777'}},{env:{DATABASE_URL:'x'}}]){
    save(data);
    await assert.rejects(plan(cwd),/APP_/);
  }
});
