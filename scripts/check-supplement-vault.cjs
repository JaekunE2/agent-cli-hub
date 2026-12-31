'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.resolve('dist/check-vault-'));
const file=name=>path.join(dir,name);
function put(name,data){
  fs.mkdirSync(path.dirname(file(name)),{recursive:true});
  fs.writeFileSync(file(name),data);
}
function run(input){
  const p=require('node:child_process').spawnSync(path.resolve('dist/native-target/local/hub-import.exe'),
    ['--supplement','vault,calendar',file('old/hub')],{input,encoding:'utf8',cwd:file('new/hub'),windowsHide:true});
  assert.equal(p.status,0);
  assert.ok(!p.stdout.includes('private'));
  return JSON.parse(p.stdout);
}
try{
  put('old/hub/data/calendar.json','{"events":[{"id":"one"}]}');
  put('new/hub/config.json','{}');
  put('old/vault/skills/sample/SKILL.md','skill');
  put('old/vault/skills/sample/src/a.js','// private');
  put('old/vault/skills/keep/SKILL.md','obsolete');
  put('new/vault/skills/keep/SKILL.md','current');
  put('old/vault/skills/sample/.env','private');
  put('old/vault/manifest.json','{"skills":{}}');
  put('old/vault/harness/shared.md','shared');
  put('old/vault/harness/rules/a.rules','rule');
  put('old/vault/mcp/servers.json','{"private":{}}');
  put('old/vault/.sync-backups/b','private');
  assert.equal(run('').files,7);
  assert.ok(!fs.existsSync(file('new/vault/manifest.json')));
  assert.equal(run('APPLY\n').files,7);
  assert.equal(run('APPLY\n').files,0);
  assert.equal(fs.readFileSync(file('new/vault/skills/keep/SKILL.md'),'utf8'),'current');
  for(const name of ['skills/sample/SKILL.md','skills/sample/src/a.js','manifest.json','harness/shared.md','harness/rules/a.rules','mcp/servers.json']){
    assert.deepEqual(fs.readFileSync(file('new/vault/'+name)),fs.readFileSync(file('old/vault/'+name)));
  }
  assert.ok(!fs.existsSync(file('new/vault/skills/sample/.env')));
  assert.ok(!fs.existsSync(file('new/vault/.sync-backups')));
  console.log('PASS preview, cancel, combined apply, preservation and repeat');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
