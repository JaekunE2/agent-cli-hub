'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const addr='sample@example.test';
exports.seed=dir=>{
  // This disposable copy can only read the two synthetic modules under this fixture.
  const bin=dir+'/.local/bin';
  fs.mkdirSync(bin,{recursive:true});
  fs.copyFileSync(process.execPath,bin+'/agy-swap.exe',fs.constants.COPYFILE_FICLONE);
  const list=['● [1] [S] Fixture <'+addr+'> (Active)','↳ Status: [Free] Before',
    '○ [2] [O] Inactive <other@example.test>','Second Group','Weekly: 0% remaining'];
  const limits=['○ [2] Other name <'+addr.toUpperCase()+'>','↳ Status: [Pro] OK','↳ Gemini Models',
    '5-Hour: 62.5% remaining · resets in 1h 10m','Weekly: 50% remaining'];
  for(const [name,lines] of Object.entries({list,limits})){
    const out=lines.join('\n');
    fs.writeFileSync(dir+'/'+name,
    "require('node:fs').appendFileSync('swap.log','"+name+"\\n');console.log("+JSON.stringify(out)+");");
  }
};
exports.test=async({dir,one,two,post})=>{
  for(const r of [one,two]){
    a.equal(r.swapAvailable,true);
    a.equal(r.swapRefreshing,false);
    a.equal(r.swapAccounts.length,2);
    const [current,other]=r.swapAccounts;
    a.equal(current.active,true);a.equal(current.plan,'Pro');
    a.equal(current.name,'Fixture');a.equal(current.slot,1);
    a.equal(current.statusText,'OK');a.equal(current.error,undefined);
    a.equal(current.groups[0].fiveH,37.5);
    a.equal(current.groups[0].fiveHReset,'1h 10m');
    a.equal(other.groups[0].weekly,100);
    a.equal(other.active,false);
    a.equal(other.id,'agyswap:other@example.test');a.ok(other.error);
  }
  const calls=()=>fs.readFileSync(dir+'/swap.log','utf8').trim().split(/\r?\n/);
  a.deepEqual(calls(),['list','limits']);
  await post('swap',{account:'-bad@example.test'},400);
  await post('swap',{account:addr,cmd:'other'},400);
  await post('swap',{account:'missing@example.test'},409);
  const same=await post('swap',{account:'agyswap:'+addr});
  a.equal(same.account.id,'agyswap:'+addr);
  a.deepEqual(same.restartedTerms,[]);
  a.deepEqual(same.accounts.map(v=>v.email),[addr,'other@example.test']);
  a.deepEqual(calls(),['list','limits','list','list']);
  console.log('PASS synthetic AGY profiles, single shared refresh, usage windows, unknown account refusal and active no-op');
};
