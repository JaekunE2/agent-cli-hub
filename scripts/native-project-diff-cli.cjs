'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const base=process.env.USERPROFILE;
if(!process.env.ACH_TERM_ID||!/^native-launch-/.test(path.basename(base))||
  !process.cwd().startsWith(base+path.sep)||path.basename(process.cwd())!=='folder')throw Error('Fixture required');
const sid=randomUUID();
const stamp=new Date().toISOString();
const dir=path.join(base,'.codex','sessions',...stamp.slice(0,10).split('-'));
fs.mkdirSync(dir,{recursive:true});
const file=path.join(dir,'rollout-'+stamp.slice(0,19).replace(/:/g,'-')+'-'+sid+'.jsonl');
const write=(type,payload)=>fs.appendFileSync(file,JSON.stringify({type,payload,timestamp:new Date().toISOString()})+'\n');
const answer=(role,text)=>write('response_item',{type:'message',role,phase:role==='assistant'?'final_answer':undefined,
    content:[{type:role==='assistant'?'output_text':'input_text',text}]});
let buffer='',n=0;
process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
process.stdin.on('data',data=>{
  buffer+=data;
  const input=buffer.match(/\x1b\[200~([\s\S]*?)\x1b\[201~/)?.[1];
  if(!input)return;
  buffer='';
  n++;
  if(n===1)write('session_meta',{id:sid,cwd:process.cwd(),source:'cli',timestamp:stamp});
  answer('user',input);
  if(n===2){
    fs.writeFileSync('첫 작업 [1].txt','changed by reply\n');
    fs.writeFileSync('.env','do not include\n');
    fs.writeFileSync('../other','outside folder\n');
  }
  answer('assistant',n===1?'HUB_NEEDS_INPUT: 진행할까요?':'검증 완료했습니다.');
  fs.writeFileSync(path.join(base,'step'+n),sid);
  console.log('›');
});
console.log('›');
setInterval(()=>{if(fs.existsSync(path.join(base,'mock-complete')))process.exit(0)},80).unref();
setTimeout(()=>process.exit(0),22000);
