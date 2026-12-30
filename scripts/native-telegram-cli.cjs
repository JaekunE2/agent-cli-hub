'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-telegram-cli-'));
try{
  const env={HUB_DIR:dir,SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir,CCD_TOKEN:require('node:crypto').randomUUID()};
  const options={cwd:dir,encoding:'utf8',windowsHide:true,timeout:2500};
  const call=(vars,...args)=>spawnSync(path.resolve('dist/native-target/debug/ccd.exe'),['telegram','bridge',...args],{
    ...options,env:{...env,...vars}
  });
  const dry=call({},'--dry');
  a.equal(dry.status,0,dry.stderr);
  const info=JSON.parse(dry.stdout);
  a.equal(info.local,true);a.equal(info.network,false);a.equal(info.mode,'private');
  for(const cmd of ['/to','/switch','/upload'])a.ok(!info.commands.includes(cmd));
  a.ok(!dry.stdout.includes(env.CCD_TOKEN));
  for(const vars of [{CCD_PORT:'34567'},{CCD_BASE:'https://example.invalid'},{ACH_TERM_ID:'1'}]){
    const blocked=call(vars);
    a.equal(blocked.status,1);a.match(blocked.stderr,/로컬 허브|독립 터미널/);
  }
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({telegram:{allowedUserIds:[],secretFile:'missing.json'}}));
  const denied=call({});a.equal(denied.status,1);a.match(denied.stderr,/승인한 사용자 ID/);
  a.deepEqual(fs.readdirSync(dir),['config.json']);
  console.log('PASS Telegram dry, primary only, owner allowlist, disabled remote input. No outbound calls');
}finally{
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('native-telegram-cli-'))fs.rmSync(dir,{recursive:true,force:true});
}
