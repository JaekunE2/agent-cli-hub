'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,work,post,wait,sid})=>{
  const base={kind:'cursor',cwd:work};
  await post('new',{...base,resume:sid},409);
  const fixture=String.raw`const fs=require('node:fs'),id=process.env.ACH_TERM_ID;
if (!id||!process.env.USERPROFILE.includes('native-launch-')) throw Error('Missing fixture');
process.stdin.setRawMode(true);
let input='';
process.stdin.on('data',b=>{
  input+=b;
  if(input.includes('\x1b[201~')){
    fs.writeFileSync(id+'.received',input);
    setTimeout(()=>process.exit(0),500);
  }
});
setTimeout(()=>process.exit(1),6000);
console.log('›');
fs.writeFileSync(id+'.argv',JSON.stringify(process.argv.slice(2)));`;
  fs.writeFileSync(work+'/fixture.cjs',fixture);
  fs.writeFileSync(dir+'/cursor-agent.cmd','@echo off\r\n"'+process.execPath+'" fixture.cjs %*\r\n');
  const t=await post('new',{...base,model:'ignore-model',effort:'high',skipPermissions:true});
  const file=work+'/'+t.id;
  await wait(()=>fs.existsSync(file+'.argv'));
  a.deepEqual(JSON.parse(fs.readFileSync(file+'.argv','utf8')),[]);
  const text='cursor\nsecond';
  await post('send',{id:t.id,expectedStartedAt:t.startedAt,submit:true,text});
  await wait(()=>fs.existsSync(file+'.received'));
  a.match(fs.readFileSync(file+'.received','utf8'),/\x1b\[200~cursor[\r\n]+second\x1b\[201~/);
  console.log('PASS Cursor fresh launch, no unsupported flags, scoped chat paste');
};
