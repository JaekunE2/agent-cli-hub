'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!path.basename(__dirname).startsWith('native-launch-')||
    process.cwd()!==path.join(__dirname,'work'))throw Error('Synthetic CLI only');
require('./binding.cjs');
const id=process.env.ACH_TERM_ID;
const gate=setInterval(()=>{
  if(!fs.existsSync(id+'.run'))return;
  clearInterval(gate);
  const {sid}=JSON.parse(fs.readFileSync(id+'.result'));
  const raw=JSON.parse(fs.readFileSync(id+'.inputs','utf8'));
  const prompt=require('./unpack.cjs')(__dirname,raw);
  const branch=prompt.match(/^\[작업\] Check (Alpha|Beta)\s*$/m)?.[1];
  if(!branch)throw Error('Unexpected fixture task');
  const answer=branch==='Alpha'?'Catalog validated':'Headers verified';
  const text=[answer,'fixture-only@synthetic.invalid','C:\\Users\\UnitFixture\\private-file.txt'].join('\n');
  const folder=path.join(process.env.CODEX_HOME,'sessions');
  const log=fs.readdirSync(folder,{recursive:true}).find(f=>f.endsWith('-'+sid+'.jsonl'));
  const at=new Date();
  fs.appendFileSync(path.join(folder,log),JSON.stringify({type:'response_item',timestamp:at.toISOString(),
    payload:{type:'message',role:'assistant',phase:'final_answer',content:[{type:'output_text',text}]}})+'\n');
  fs.writeFileSync(id+'.answered',String(at.getTime()));
},40).unref();
