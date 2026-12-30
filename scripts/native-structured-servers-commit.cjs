'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({preview,commit,save,verify,read,write,base,script,marker,clis})=>{
  const stale=await preview();
  write('codex',base.codex+'# local edit\n');
  await commit(stale,409);
  a.equal(read('agy'),base.agy);
  const changed=await preview();
  fs.appendFileSync(script,'\n// new version\n');
  await commit(changed,409);
  a.ok(!(await preview()).serverProof);
  await verify();
  const calls=fs.readFileSync(marker,'utf8');
  const ticket=await preview();
  const done=await commit(ticket);
  await commit(ticket,409);
  for(const k of clis){
    a.ok(!done.report.clis[k].failed,k);
    a.ok(read(k).includes('never-displayed'));
    a.equal(done.state.mcps[0].slots[k][0],'configured');
  }
  a.match(read('claude'),/^\ufeff\{\r\n  "unrelated"  : 90071992547409931/);
  a.match(read('claude'),/"own":\{"command": "personal"\}/);
  a.ok(read('codex').startsWith(base.codex+'# local edit\n'));
  a.ok(!(await preview()).serverProof);
  await save({enabled:false});
  const edited=read('agy').replace('never-displayed','local-override');
  write('agy',edited);
  const remove=await preview();
  a.equal(remove.profiles.agy.servers[0].action,'blocked');
  a.equal(remove.profiles.codex.servers[0].action,'remove');
  const end=await commit(remove);
  a.equal(end.report.clis.agy.failed,false);
  a.equal(read('agy'),edited);
  a.equal(read('codex'),base.codex+'# local edit\n');
  a.ok(!read('claude').includes('fixture'));
  a.equal(fs.readFileSync(marker,'utf8'),calls);
};
