'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({root,run,calls,file,write,fail,code,json})=>{
  // Inert plain text. No interpreter or script may run in preflight.
  const exe=process.platform==='win32'?'python.exe':'python';
  write(exe,'not an executable');
  const opts=['agent','--agent-tools','approved:fixture','--root',root,'--tool-program',file(exe)];
  const count=calls.length;
  const dry=JSON.parse(await run(...opts,'--dry'));
  a.deepEqual(dry,{tool:'fixture',approved:true,executed:false,confirmationRequired:true});
  await fail(...opts,'note.md');
  await fail(...opts.slice(0,-1),file('note.md'),'--dry');
  const manifest=JSON.parse(fs.readFileSync(file(json)));
  write(json,JSON.stringify({...manifest,approvedBy:'trust-new-tools'}));
  await fail(...opts,'--dry');
  write(json,JSON.stringify(manifest));
  const original=fs.readFileSync(file(code));
  write(code,'# updated source');
  await fail(...opts,'--dry');
  write(code,original);
  a.equal(calls.length,count);
};
