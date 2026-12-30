'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
exports.seed=dir=>{
  fs.writeFileSync(dir+'/config.json',JSON.stringify({antigravity:true}));
  fs.mkdirSync(dir+'/ai-usage');
  fs.writeFileSync(dir+'/ai-usage/accounts.json',JSON.stringify({accounts:[
    {id:'extra',label:'Extra',type:'gemini'},{id:'codex2',label:'Codex 2',type:'codex',authPath:'fixture-only'}
  ]}));
};
exports.check=async(dir,api,id,active=false)=>{
  const quota=(value,age=0)=>fs.writeFileSync(dir+'/agy-quota.json',JSON.stringify({
    account:'private@example.test',fetchedAt:new Date(Date.now()-age).toISOString(),
    groups:[{name:'GEMINI',fiveH:value,weekly:23},{name:'OTHER',fiveH:100,weekly:null}]
  }));
  const report=()=>api('switch/candidates?id='+id);
  const row=v=>v.candidates.find(c=>c.id==='__cli__:agy');
  quota(31);
  const v=await report();
  a.equal(v.sourceAgent,'agy');
  a.equal(v.stale,false);a.equal(v.usageAvailable,true);
  a.equal(row(v).current,active);a.equal(row(v).best,!active);a.equal(row(v).score,69);
  a.equal(v.candidates.find(c=>c.id==='extra').fiveH,null);
  a.ok(!v.candidates.some(c=>c.agent!=='agy'&&c.best));
  a.ok(!JSON.stringify(v).includes('private@example.test'));
  if(active)return;
  quota(100);
  const empty=await report();
  a.equal(row(empty).usable,false);a.equal(row(empty).limited,true);
  a.ok(!empty.candidates.some(c=>c.best));
  quota(8,310000);
  const old=await report();
  a.equal(old.stale,true);a.equal(old.usageAvailable,false);
  a.equal(row(old).fiveH,null);a.equal(row(old).usable,true);
  a.ok(!old.candidates.some(c=>c.best));
  console.log('PASS AGY fresh, limited, stale and isolated account recommendations');
};
