'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createAccountPrefsStore,rememberLaunchPrefs}=require('../account-prefs');
const {createProjectRoutes}=require('../routes-projects');

test('only persisted defaults are reported, retries are conditional and repeated saves skip disk',async t=>{
 const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-prefs-'));
 const file=path.join(baseDir,'prefs.json');
 const temp=file+'.tmp';
 t.after(()=>{
  if(fs.existsSync(temp))fs.rmdirSync(temp);
  if(fs.existsSync(file))fs.unlinkSync(file);
  fs.rmdirSync(baseDir);
 });
 const accountPrefs=createAccountPrefsStore({file});
 const {handleProjectRoutes}=createProjectRoutes({baseDir,accountPrefs,config:{},projects:{list:()=>[]}});
 const cfg={agent:'codex',account:'demo',model:'alpha',effort:'low'};
 const route=async body=>{
  const url=new URL('http://test/api/account-prefs');
  let result;
  await handleProjectRoutes(url.pathname,url,{method:body?'POST':'GET'},null,async()=>body,
   (_,status,value)=>{result={status,...value}},()=>true);
  return result;
 };
 const first=await route(cfg);
 assert.equal(first.status,200);
 const expected={account:first.byAccount.demo.updatedAt,cli:first.byCli.codex.updatedAt};
 const retry={...cfg,model:'beta',expected};
 fs.mkdirSync(temp);
 assert.deepEqual(await route(cfg),first);
 const fail=await route(retry);
 assert.equal(fail.status,503);
 assert.equal(fail.ok,false);
 assert.ok(!fail.error.includes(file));
 assert.doesNotThrow(()=>rememberLaunchPrefs(accountPrefs,retry));
 assert.deepEqual(await route(),first);
 assert.equal(accountPrefs.reload().byCli.codex.model,'alpha');
 fs.rmdirSync(temp);
 const saved=await route(retry);
 assert.equal(saved.byAccount.demo.model,'beta');
 assert.ok(saved.byCli.codex.updatedAt>expected.cli);
 assert.deepEqual(await route(retry),saved);
 assert.equal((await route({...cfg,expected})).status,409);
 const moved=await route({...cfg,account:'other',model:'recent'});
 assert.equal((await route({...cfg,expected:{account:saved.byAccount.demo.updatedAt,cli:saved.byCli.codex.updatedAt}})).status,409);
 assert.deepEqual(await route(),moved);
 assert.equal(accountPrefs.reload().byCli.codex.model,'recent');
});
