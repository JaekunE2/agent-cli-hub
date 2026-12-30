'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({api,wait,create,state})=>{
  const {id}=await api(create,201);
  let revision=0;
  const patch='*** Begin Patch\n*** Update File: note.md\n@@\n-first\n+updated\n*** End Patch';
  const calls=['apply_patch','write_file','edit_file','delete_path','make_dir','create_directory','run_command','mcp_example','unknown'].map(tool=>[tool,patch]);
  calls.push(['apply_patch',patch.replace('-first','-stale')],['apply_patch',patch.replace('note.md','../note.md')]);
  for(const [tool,change] of calls){
    const before=state.calls.length;
    const text='tool:|'+tool+'|'+JSON.stringify({path:'note.md',command:'fixture-never-run',patch:change});
    await api({id,action:'send',revision,text},202);
    const v=await wait(id,row=>row.status==='failed'&&row.revision>revision);
    revision=v.revision;
    const t=v.messages.at(-1).tools.at(-1);
    a.equal(t.reason,tool==='unknown'?'unavailable':'denied',tool);
    a.equal(t.outcome,'failed');
    a.doesNotMatch(JSON.stringify(t),/fixture-never-run|note\.md/);
    if(tool==='apply_patch')a.match(t.detail,change===patch?/\+1 −1/:/문맥/);
    a.equal(state.calls.length,before+1);
    a.equal(fs.readFileSync(create.cwd+'/note.md','utf8'),'first\nsecond\nthird\n');
  }
};
