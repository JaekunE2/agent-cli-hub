'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createUnifiedVault}=require('../unified-vault');
function setup(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-review-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return {root,vault:createUnifiedVault({repoRoot:root,homeDir:root})};
}
test('vault never returns environment or header values and preserves ordered arguments',t=>{
  const {vault}=setup(t);
  const args=['','D:\\a folder\\x y','"test"','  ','a,b'];
  const cfg={name:'test',command:'test',args,targets:['local'],env:{A:'demo',B:'leave',C:'delete'}};
  const first=vault.saveMcp(cfg);
  assert.deepEqual(Object.values(first.mcps[0].env),Array(3).fill('••••••'));
  vault.updateMcpTargets({name:'test',targets:['codex','local'],enabled:true});
  vault.saveMcp({...cfg,env:{A:'••••plus'},keepEnv:['B']});
  const saved=vault.localResources().mcps[0][1];
  assert.deepEqual(saved.args,args);
  assert.deepEqual(saved.env,{A:'••••plus',B:'leave'});
  const http=vault.saveMcp({name:'web',url:'https://test.invalid',headers:{Custom:'demo'}});
  assert.equal(http.mcps[1].headers.Custom,'••••••');
});
test('preview makes no moves, scoped retry links just one skill',t=>{
  const {vault,root}=setup(t);
  const dir=path.join(root,'.claude','skills','demo');
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'SKILL.md'),'# Local demo');
  assert.equal(vault.gatherFromClis({preview:true}).plan[0].action,'move');
  assert.ok(fs.existsSync(dir));
  vault.gatherFromClis();
  vault.saveSkill({name:'demo'});
  vault.saveSkill({name:'other'});
  const block=path.join(root,'.codex');
  fs.writeFileSync(block,'blocked');
  const one=vault.syncToClis({clis:['codex','claude'],onlySkills:['demo'],partial:true});
  assert.ok(one.report.clis.codex.failed);
  assert.equal(one.state.skills[0].slots.claude[0],'linked');
  fs.unlinkSync(block);
  const two=vault.syncToClis({clis:['codex'],onlySkills:['demo'],partial:true});
  assert.equal(two.state.skills[0].slots.codex[0],'linked');
  assert.equal(two.state.skills[1].slots.codex[0],'empty');
  assert.throws(()=>vault.saveRule({name:'a/b',createOnly:true}));
  vault.saveRule({name:'a',content:'one',createOnly:true});
  assert.throws(()=>vault.saveRule({name:'a.md',createOnly:true}));
  assert.throws(()=>vault.saveRule({name:'a',baseContent:'stale',content:'two'}));
  assert.equal(vault.getState().rules[0].content,'one');
});
