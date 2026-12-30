'use strict';
// Private fixture PTY only. Capture input without ever executing it.
const fs=require('node:fs'),path=require('node:path');
const base=process.env.USERPROFILE||'',id=process.env.ACH_TERM_ID;
if(!/^\d+$/.test(id)||!path.basename(base).startsWith('hub-structured-')||
  path.resolve(process.cwd())!==path.resolve(base,'work'))throw Error('Synthetic CLI expected');
process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
let all='';
process.stdin.on('data',part=>{
  all+=part;
  const body=all.match(/\x1b\[200~([\s\S]*?)\x1b\[201~/)?.[1];
  if(!body)return;
  all='';
  fs.appendFileSync(path.join(base,id+'.received'),JSON.stringify(body)+'\n');
  console.log('esc to interrupt');
});
fs.writeFileSync(path.join(base,id+'.fixture'),'');
console.log('›');
setInterval(()=>{if(fs.existsSync(path.join(base,'mock-complete'))||fs.existsSync(path.join(base,id+'.end')))process.exit(0)},80).unref();
setTimeout(()=>process.exit(0),8500);
