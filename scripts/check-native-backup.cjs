'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-settings-'));
const key=require('node:crypto').randomUUID(),ref='a'.repeat(32);
function write(name,value){
  const file=path.join(dir,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value));
}
async function run(){
  process.env.CCD_NATIVE_RELAY='0';process.env.CCD_USAGE_DIR=dir+'/ai-usage';
  write('.token',key);write('config.json',{vaultDir:'vault'});
  write('data/webhooks.json',{hook:'excluded-field'});
  write('data/ui-prefs.json',{sideStaleDays:10,dailyTokenBudget:500000,token:'excluded-field'});
  write('session-groups.json',{version:1,groups:[{id:'g1',name:'Work',wikiRef:ref,noteAt:4}],
    assignments:{'term:1':'g1','term:2':'g1'}});
  write('data/group-wiki/'+ref+'.json',{id:'g1',note:'first',wiki:[{id:'page',title:'Work',updatedAt:4,body:'현재 내용'}],
    wikiVersions:[{id:'page',body:'이전 내용',updatedAt:1}],wikiTrash:[{id:'old',body:'휴지통',deletedAt:2}]});
  write('vault/slash-snippets.json',{snippets:[{name:'review',prompt:'Review {{folder}}',private:'excluded-field'}]});
  write('vault/skills/deploy-check/SKILL.md','# Example');
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  try{
    const api=async(body,status=200,extra={})=>{
      const r=await h.api('system/backup/'+(body?'import':'export'),{method:body?'POST':'GET',
        headers:{'x-token':key,'content-type':'application/json',...extra},body:body?JSON.stringify(body):undefined});
      const result=await r.json();
      a.equal(r.status,status,result.error||'backup');
      a.match(r.headers.get('cache-control'),/no-store/);
      a.equal(r.headers.get('x-content-type-options'),'nosniff');
      if(!body&&r.ok)a.match(r.headers.get('content-disposition'),/agent-cli-hub-backup-\d{8}\.json/);
      return result;
    };
    if(process.argv.includes('--reference'))await require('./native-backup-reference.cjs')({h,dir,key,write});
    else if(process.argv.includes('--parallel'))await require('./native-backup-parallel.cjs')({h,dir,key,write});
    else await require('./native-backup-cases.cjs')({api,h,dir,ref,key,write});
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
