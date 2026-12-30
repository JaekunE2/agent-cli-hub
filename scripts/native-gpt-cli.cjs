'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-gpt-cli-'));
try{
  const env={HUB_DIR:dir,SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir};
  const call=(...args)=>spawnSync(path.resolve('dist/native-target/debug/ccd.exe'),['gpt','--dry',...args],{
    env,encoding:'utf8',cwd:dir,input:'synthetic input',windowsHide:true,timeout:3000
  });
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({gpt:{model:'mock',codex:'x.invalid'}}));
  fs.writeFileSync(path.join(dir,'note.txt'),'synthetic');
  fs.writeFileSync(path.join(dir,'pic.png'),Buffer.from('89504e470d0a1a0a','hex'));
  const r=call('--account','explicit','--file','note.txt','--via','local','--image','pic.png','--verbose');
  a.equal(r.status,0,r.stderr);
  const data=JSON.parse(r.stdout);
  a.equal(data.model,'mock');a.equal(data.sandbox,'read-only');
  a.equal(data.images,1);a.equal(data.attempts,1);
  a.ok(data.ephemeral&&data.explicitAccount&&data.inputBytes>20);
  a.ok(!r.stdout.includes('synthetic'));
  for(const args of [['--via','hub'],['--model','-bad'],['--file','config.json'],['--image','note.txt']])
    a.notEqual(call(...args).status,0);
  console.log('PASS ccd gpt dry-only settings, stdin, text/image, explicit profile and refusal guards');
} finally {
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('native-gpt-cli-'))fs.rmSync(dir,{recursive:true,force:true});
}
