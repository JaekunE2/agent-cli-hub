'use strict';
const fs=require('node:fs');
const open='\x1b[200~',close='\x1b[201~';
const show=text=>process.stdout.write('\x1b[2J\x1b[H'+text);
let pending='',dismiss=false,working=false;

function command(name){
  if(name==='END-TEST')process.exit(0);
  if(name==='BEGIN-PROMPT'){
    working=true;
    show('esc to interrupt\r\n');
  }
  if(name==='CODEX-START'||name==='CODEX-QUEUE'||name==='SHOW-DRAFT'){
    dismiss=true;
    if(name==='SHOW-DRAFT')show('› 작성중');
    else if(name==='CODEX-START')show('› CODEX-START\r\n◦ Working (3s • esc to interrupt)\r\n› ');
    else show('Queued follow-up inputs\r\n· CODEX-QUEUE\r\n› ');
  }
}

// PTY reads can split both the command and its bracketed-paste delimiters.
function consume(part){
  pending+=part;
  while(pending){
    const esc=pending.indexOf('\x1b');
    if(esc<0){pending='';return}
    pending=pending.slice(esc);
    if(dismiss){
      dismiss=false;
      show('› ');
      pending=pending.slice(1);
      continue;
    }
    if(open.startsWith(pending))return;
    if(!pending.startsWith(open)){pending=pending.slice(1);continue}
    const end=pending.indexOf(close,open.length);
    if(end<0)return;
    const name=pending.slice(open.length,end).split(' ',1)[0];
    pending=pending.slice(end+close.length);
    command(name);
  }
}

process.stdin.setRawMode(true);
process.stdin.on('data',bytes=>{
  fs.appendFileSync('sent',bytes);
  // Force the split regression even on machines that return each paste in one read.
  for(let i=0;i<bytes.length;i+=5)consume(bytes.toString('latin1',i,i+5));
});
fs.writeFileSync('ready','');
setInterval(()=>{
  if(fs.existsSync('fixture-complete'))process.exit(0);
  if(working&&fs.existsSync('show-prompt')){
    working=false;
    show('› ');
  }
},100);
setTimeout(()=>process.exit(2),90000);
