'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');

module.exports=async({dir,work,post,terms,pty,h})=>{
  const sid=crypto.randomUUID(),id='129',base=dir+'/.gemini/antigravity-cli/conversations';
  const row={id,agent:'agy',sessionId:sid,cwd:work,startedAt:10};
  const restore=term=>pty('lifecycle',{op:'restore',hostPid:h.id.ptyPid,id:'restore',term});
  const current=async()=> (await terms()).filter(r=>r.meta.sessionId===sid);
  await restore([row,{...row,id:'130'}]);
  const [sleep]=await current();
  a.equal((await current()).length,1);
  a.equal(sleep.id,id);
  const target={id,startedAt:sleep.startedAt};
  const log=work+'/agy-resume.log';
  require('./native-lifecycle-setup.cjs').cli(dir,'agy','agy-resume.log');
  fs.mkdirSync(base,{recursive:true});
  fs.writeFileSync(base+'/'+sid+'.db','');
  await post('wake',target,409);
  a.equal(fs.existsSync(log),false);
  fs.writeFileSync(base+'/'+sid+'.pb','test-only');
  const awake=await post('wake',target);
  a.equal(awake.id,id);
  a.ok(awake.startedAt>sleep.startedAt);
  await restore([{...row,id:'130'}]);
  a.equal((await current()).length,1);
  a.equal((await current())[0].meta.cwd,work);
  a.equal(fs.readFileSync(log,'utf8').trim(),id+' --conversation '+sid);
  a.equal(fs.readFileSync(base+'/'+sid+'.pb','utf8'),'test-only');
};
