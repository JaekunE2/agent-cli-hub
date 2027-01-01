'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

module.exports=async({mode,list,turn,item,deny,dir,act,hint})=>{
  await mode('draft');
  await turn(['API 응답 오류 수정','API 응답 오류를 수정하고 회귀 테스트를 통과했습니다.']);
  const id=await item('draft');
  await mode('auto');
  const before=await list();
  const vaultDir=path.join(dir,'new-vault');
  fs.mkdirSync(vaultDir);
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({vaultDir}));
  a.equal((await list()).mode,'off');
  await deny({op:'install',id,revision:before.revision,confirmed:true});
  a.deepEqual(fs.readdirSync(vaultDir),[]);
  await act('install',{id});
  a.equal(await item('active'),id);
  a.equal((await list()).mode,'off');
  await hint('API 응답 수정');
  a.ok(fs.existsSync(path.join(vaultDir,'skills',id,'SKILL.md')));
  a.deepEqual(fs.readdirSync(path.join(dir,'vault')),[]);
  console.log('PASS Vault change blocks stale consent and one manual install never rearms automatic mode');
};
