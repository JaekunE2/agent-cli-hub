'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,sub,post,file,cid,pid})=>{
  const original=fs.readFileSync(file(dir,pid),'utf8');
  const req={kind:'codex',resume:pid,recoverFollowUp:'fixture follow-up',cwd:dir};
  const unrelated=await post({...req,resume:cid},409);
  a.equal(unrelated.code,'RECOVERY_UNCONFIRMED');
  await post({...req,failedTermId:1872},409);
  const term=await post(req);
  a.equal(term.recovered,true);
  a.equal(term.cwd,sub);
  a.notEqual(term.sessionId,pid);
  a.equal(fs.readFileSync(file(dir,pid),'utf8'),original);
  const rows=()=>JSON.parse(fs.readFileSync(dir+'/.branches.json','utf8')).branches.filter(r=>r.parentSessionId===pid);
  a.equal(rows().length,1);
  a.equal(rows()[0].mode,'handoff');
  a.equal(rows()[0].termId,term.id);
  const replay=await post(req);
  a.equal(replay.replayed,true);
  a.equal(replay.id,term.id);
  a.equal(rows().length,1);
  for(const f of fs.readdirSync(dir+'/data/terminal-launches').filter(n=>n.endsWith('.json'))){
    const data=fs.readFileSync(dir+'/data/terminal-launches/'+f,'utf8');
    a.ok(!data.includes(req.recoverFollowUp));
  }
  console.log('PASS Codex explicit recovery, source proof, original folder, duplicate suppression and compact receipt');
};
