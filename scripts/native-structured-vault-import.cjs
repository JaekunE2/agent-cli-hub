'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,dir})=>{
  const root=path.join(dir,'vault-gather');
  fs.mkdirSync(root);
  const route=(k='',body=null,query={},status=200)=>api(body,status,query,{},'vault'+k);
  const post=(k,b,status=200)=>route('/'+k,b,{},status);
  await post('dir',{vaultDir:root});
  for(const [f,body] of Object.entries({
    '.codex/config.toml':'[mcp_servers.fixture]\ncommand="node"\n[mcp_servers.fixture.env]\nKEY="hide-env"\n',
    '.codex/AGENTS.md':'local\n<!-- hub-vault:begin -->managed<!-- hub-vault:end -->',
    '.codex/skills/demo/SKILL.md':'---\nname: demo\ndescription: fixture\n---',
    '.codex/rules/a.md':'rule'
  })){
    fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});
    fs.writeFileSync(path.join(dir,f),body);
  }
  const cli='codex',install={cli,enabled:false,targets:['codex'],sync:false};
  const profile=path.join(dir,'.codex','config.toml');
  const raw=fs.readFileSync(profile,'utf8');
  const demo=path.join(dir,'.codex','skills','demo');
  fs.writeFileSync(path.join(demo,'example.md'),'more detail');
  await post('import',{...install,skills:['../../bad']},400);
  await post('import',{...install,mcps:['fixture']},409);
  const imported=await post('import',{...install,skills:['demo'],rules:['a.md'],importHarness:true});
  a.equal(imported.importedSkills,1);
  a.equal(imported.importedRules,1);
  a.ok(imported.importedHarness);
  a.equal(imported.movedSkills,0);
  a.match(imported.state.sharedHarness,/local/);
  a.doesNotMatch(imported.state.sharedHarness,/hub-vault:begin/);
  a.ok(imported.cliData.skills.some(sk=>sk.name==='demo'&&sk.inVault));
  a.equal(fs.readFileSync(path.join(root,'skills','demo','example.md'),'utf8'),'more detail');
  a.ok(fs.existsSync(path.join(demo,'SKILL.md')));
  a.equal(fs.readFileSync(profile,'utf8'),raw);
  await post('gather',{},409);
  const preview=await route('/gather');
  a.ok(preview.plan.some(row=>row.name==='fixture'&&row.action==='keep'));
  a.doesNotMatch(JSON.stringify(preview),/hide-env/);
  fs.writeFileSync(path.join(dir,'.claude.json'),JSON.stringify({mcpServers:{viewer:{command:'test'}}}));
  await post('gather',{},409);
  const {plan}=await route('/gather');
  a.ok(plan.some(row=>row.name==='viewer'&&row.action==='copy'));
  const gathered=await post('gather',{});
  a.equal(gathered.addedMcps,1);
  a.ok(gathered.state.mcps.some(s=>s.name==='viewer'&&s.source==='claude'));
  a.doesNotMatch(JSON.stringify(gathered),/hide-/);
  a.equal(fs.readFileSync(profile,'utf8'),raw);
};
