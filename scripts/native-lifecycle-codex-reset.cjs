'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({dir,h,key})=>{
  const email='sandbox@example.invalid',file=dir+'/.codex/auth.json';
  const fake=s=>fs.writeFileSync(file,JSON.stringify({tokens:{id_token:'fixture.'+
    Buffer.from(JSON.stringify({email:s})).toString('base64url')+'.fixture'}}));
  fake(email);
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\n"'+process.execPath+'" "%~dp0account.cjs" %*\r\n');
  fs.writeFileSync(dir+'/account.cjs',`
    if(process.argv[2]!=='app-server'||!process.env.CODEX_HOME.endsWith('.codex'))process.exit(2);
    const fs=require('node:fs');
    const read=require('node:readline').createInterface({input:process.stdin});
    read.on('line',s=>{
      const {id,method,params}=JSON.parse(s);
      fs.appendFileSync('requests.log',method+'\\n');
      if(!id)return;
      let result={};
      if(method==='account/read')result={account:{type:'chatgpt',email:'sandbox@example.invalid'}};
      if(method==='account/rateLimits/read')result={privateField:'private-data',rateLimitResetCredits:{
        availableCount:2,credits:[{title:'Test',expiresAt:100,hidden:'private-data'}]}};
      if(method.endsWith('/consume')&&params.idempotencyKey==='synthetic-request-001')result={outcome:'alreadyRedeemed'};
      console.log(JSON.stringify({id,result}));
    })`);
  const path='codex/reset-credits';
  const request=async(b,status)=>{
    const res=await h.api(b?path:path+'?account=auto-codex',b?{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(b)}:{});
    const r=await res.json();a.equal(res.status,status,r.error);a.doesNotMatch(JSON.stringify(r),/private-data/);
    return r;
  };
  const post={account:'auto-codex',confirmed:true,idempotencyKey:'synthetic-request-001'};
  await request({...post,confirmed:false},400);
  await request({...post,idempotencyKey:''},400);
  a.ok(!fs.existsSync(dir+'/requests.log'));
  a.equal((await request(null,200)).rateLimitResetCredits.availableCount,2);
  a.equal((await request(post,200)).outcome,'alreadyRedeemed');
  fake('other@example.invalid');
  await request(post,400);
  const log=fs.readFileSync(dir+'/requests.log','utf8');
  a.equal(log.split('/consume').length,2);a.doesNotMatch(log,/thread|turn|prompt/);
  console.log('PASS isolated Codex ticket lookup, confirmation, idempotency and mismatch');
};
