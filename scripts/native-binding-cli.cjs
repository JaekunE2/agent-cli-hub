'use strict';
// Runs only under an isolated fixture with a synthetic home and no provider on PATH.
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const id=process.env.ACH_TERM_ID;
if(!id||!process.env.CODEX_HOME||!process.env.USERPROFILE.includes('native-launch-'))throw Error('Fixture required');
process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
let all='';
process.stdin.on('data',chunk=>{
  all+=chunk;
  const objective=all.match(/^\/goal ([^\r\n]+)[\r\n]/)?.[1];
  const text=objective||all.match(/\x1b\[200~([\s\S]*?)\x1b\[201~/)?.[1];
  if(!text)return;
  all='';
  if(text.startsWith('reconnect ')){
    fs.writeFileSync(id+'.submission',text);
    return;
  }
  const stamp=new Date().toISOString();
  const dir=path.join(process.env.CODEX_HOME,'sessions',...stamp.slice(0,10).split('-'));
  fs.mkdirSync(dir,{recursive:true});
  const tag=text.match(/ \[Hub SMART ([a-f0-9]{24})\]/)?.[1];
  const line=(type,payload)=>JSON.stringify({type,timestamp:stamp,payload})+'\n';
  function save(body,source='cli',cwd=process.cwd()){
    const sid=randomUUID();
    const file=path.join(dir,'rollout-'+stamp.slice(0,19).replace(/:/g,'-')+'-'+sid+'.jsonl');
    const prefix=objective?line('event_msg',{type:'thread_goal_updated',goal:{status:'active',objective:body}}):'';
    const user=objective?line('response_item',{type:'message',role:'user',content:[
      {type:'input_text',text:'<codex_internal_context source="goal">continue</codex_internal_context>'}
    ]}):line('response_item',{type:'message',role:'user',content:[{type:'input_text',text:body}]});
    fs.writeFileSync(file,line('session_meta',{id:sid,source,cwd,timestamp:stamp})+prefix+
      line('event_msg',{type:'task_started',turn_id:'one'})+user+
      line('response_item',{type:'message',role:'assistant',phase:'commentary',
        content:[{type:'output_text',text:'[[HUB_PROGRESS|'+tag+'|37|[Build] mock]]'}]}));
    return sid;
  }
  save(text,'subagent');
  save(text,'cli',process.env.USERPROFILE);
  save('wrong input');
  if(text==='ambiguous')save(text);
  if(fs.existsSync('project-test'))fs.appendFileSync(id+'.inputs',JSON.stringify(text)+'\n');
  const sid=save(text);
  fs.writeFileSync(id+'.result',JSON.stringify({sid,tag}));
  console.log('esc to interrupt');
});
console.log(fs.existsSync('project-test')?'›':'ready');
fs.writeFileSync(id+'.ready','');
// End this mock as soon as its harness is done. Keep a fallback for a crashed harness.
setInterval(()=>{if(fs.existsSync('mock-complete'))process.exit(0)},80).unref();
// Restart exercises two launches, and may briefly contend with other Windows test hosts.
setTimeout(()=>process.exit(0),fs.existsSync('restart-test')?65000:20000);
