'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({post,route,dir,api,root})=>{
  const write=(name,data)=>{
    const file=path.join(dir,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,data);
    return file;
  };
  const toml='[profile]\nprivate="hide-profile"\n[mcp_servers.fixture]\ncommand="node"\nargs=["ok"]\n'+
    '[mcp_servers.fixture.env]\nKEY="hide-env"\n';
  const config=write('.codex/config.toml',toml);
  write('.codex/skills/demo/SKILL.md','---\nname: test\ndescription: Example\n---\ntext');
  write('.codex/skills/unlisted/SKILL.md','---\nname: unlisted\nuser-invocable: false\n---');
  write('.codex/skills/draft/SKILL.md','original untouched');
  write('.codex/AGENTS.md','local\n<!-- hub-vault:begin -->\n## [규칙: policy.md]\npolicy body\n<!-- hub-vault:end -->');
  write('.codex/rules/a.md','test-rule');
  write('.claude/commands/review.md','---\ndescription: test\n---');
  write('.gemini/antigravity-cli/skills/local/SKILL.md','---\nname: sample\n---');
  const {cliData:v}=await route('/cli',null,{cli:'codex'});
  a.equal(v.rules[0].vaultName,'codex-a.md');
  a.equal(v.harness.customContent,'local');
  a.equal(v.mcps[0].name,'fixture');
  a.doesNotMatch(JSON.stringify(v),/hide-/);
  const state=await route();
  a.deepEqual(state.rules[0].slots.codex,['configured']);
  a.deepEqual(state.skills[0].slots.codex,['conflict']);
  await api({name:'save',prompt:'test snippet'},200,{},{} ,'slash-snippets');
  for(const [agent,want] of [['codex','$test'],['claude','/review'],['agy','/sample']]){
    const {commands}=await api(null,200,{agent},{},'slash-commands');
    a.ok(commands.some(c=>c.command===want&&c.takesArgs),agent);
    a.ok(commands.some(c=>c.command==='/save' && c.customSnippet && c.snippet==='test snippet'));
    a.ok(!commands.some(c=>c.command.includes('unlisted')||c.command.includes('draft')));
  }
  await api(null,400,{agent:'codex',termId:'invalid'},{},'slash-commands');
  await require('./native-vault-update.cjs')({post,root});
  await post('skill',{name:'draft',action:'save',targets:['codex'],enabled:true,sync:false});
  const {report}=await post('sync',{clis:['codex'],onlySkills:['draft'],partial:true});
  a.ok(report.clis.codex.failed);
  a.equal(fs.readFileSync(config,'utf8'),toml);
  a.equal(fs.readFileSync(path.join(dir,'.codex/skills/draft/SKILL.md'),'utf8'),'original untouched');
};
