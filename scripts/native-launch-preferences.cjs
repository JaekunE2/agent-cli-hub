'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,post,prefs,wait})=>{
  const read=()=>JSON.parse(fs.readFileSync(dir+'/account-prefs.json','utf8'));
  const cwd=dir+'/new-launches';
  fs.mkdirSync(cwd);
  const cli={kind:'codex',cwd,model:'test-mini',effort:'high'};
  // The earlier Fast child opted out. Launch success must already include the persisted defaults.
  a.equal(prefs.byCli.codex.serviceTier,'');
  a.equal(prefs.byAccount['__cli__:codex'].serviceTier,'');
  a.deepEqual(read(),prefs);
  for(const bad of [{serviceTier:'invalid'},{kind:'claude',serviceTier:'fast'}]){
    a.equal((await post('new',{...cli,...bad},409)).code,'INVALID_LAUNCH');
  }
  a.deepEqual(read(),prefs);
  let last=prefs.byCli.codex.updatedAt;
  for(const serviceTier of ['fast','default']){
    const term=await post('new',{...cli,serviceTier});
    a.equal(term.serviceTier,serviceTier);
    const saved=read();
    for(const row of [saved.byCli.codex,saved.byAccount['__cli__:codex']]){
      a.equal(row.serviceTier,serviceTier);
      a.equal(row.model,cli.model);
      a.equal(row.effort,cli.effort);
      a.ok(row.updatedAt>last);
    }
    last=saved.byCli.codex.updatedAt;
    const log=cwd+'/'+term.id+'.log';
    await wait(()=>fs.existsSync(log));
    const args=fs.readFileSync(log,'utf8');
    a.ok(args.includes('service_tier=')&&args.includes(serviceTier));
  }
  await post('new',{kind:'claude',cwd,model:'mock-claude',effort:'low'});
  const saved=read();
  a.equal(saved.byCli.claude.model,'mock-claude');
  a.equal(saved.byAccount.default.serviceTier,'');
  a.equal(saved.byCli.codex.serviceTier,'default');
  console.log('PASS launch preferences before response, opt-out, Fast, default, Claude and invalid tier');
};
