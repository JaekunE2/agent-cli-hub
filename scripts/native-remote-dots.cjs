'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async(req,work)=>{
  for(const path of ['sessions','jobs?ids=test','relay/status','guide','app']){
    await req('dots/'+path,null,403);
  }
  for(const path of ['send','send-files','run','sessions/mode','sessions/share','sessions/decide',
    'dispatch','open-hub-session','read-session','handoff-session','handoff-session-files',
    'profiles','login','install','mcp-register','artifact','relay/recovery','relay/diagnose','list','messages','query-all','insights','relay/config','relay/thread/P1/reset']){
    await req('dots/'+path,{termId:1},403);
  }
  for(const name of ['dots-profiles.json','dots-sessions.json','dot-jobs.json','dots-recovery.json']){
    a(!fs.existsSync(work+'/data/'+name));
  }
};
