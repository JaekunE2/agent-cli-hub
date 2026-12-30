'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const email='sample@example.test',cfg='/data/google-benefits.json';
exports.seed=dir=>{
  require('./native-lifecycle-agy-swap.cjs').seed(dir);
  const cmd=dir+'/agy.cmd';
  const old=fs.readFileSync(cmd,'utf8');
  fs.writeFileSync(cmd,old.replace('@echo off','@echo off\r\nif "%1"=="--print" goto usage')+
    'exit /b\r\n:usage\r\necho %* >> probe.log\r\ntype agy-output.txt\r\n');
  fs.writeFileSync(dir+'/agy-output.txt',JSON.stringify({command:{data:{account:email,
    groups:[{name:'Gemini Models',description:'Models within this group: Gemini 4 Neon',
      buckets:[{window:'5h',remaining_fraction:0.625},{window:'weekly',remaining_fraction:0.5}]}]}}}));
  fs.writeFileSync(dir+cfg,JSON.stringify({[email]:{tier:'pro',future:'preserved'}}));
};
exports.test=async({dir,key,h,api})=>{
  const post=async(route,data,status=200)=>{
    const r=await h.api('agy/'+route,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(data)});
    a.equal(r.status,status);return r.json();
  };
  const [one,two]=await Promise.all([api('agy/quota?force=1'),post('usage',{})]);
  for(const v of [one,two,await api('agy/quota')]){
    a.equal(v.ok,true);a.equal(v.stale,false);
    a.equal(v.quota.account,email);
    a.equal(v.quota.groups[0].fiveH,37.5);a.equal(v.quota.groups[0].weekly,50);
  }
  a.equal(fs.readFileSync(dir+'/probe.log','utf8').trim(),'--print /usage --output-format json');
  await require('./native-lifecycle-agy-swap.cjs').test({dir,one,two,post});
  const saved=await post('benefits/config',{email,tier:'ultra5',bqProject:'sample',bqTable:'sample.billing.table'});
  a.equal(saved.config.monthlyUsd,40);
  const get=await api('agy/benefits');
  a.equal(get.accounts[email].devCredits.bqConfigured,true);
  a.equal(get.accounts[email].config.tier,'ultra5');
  a.ok(!JSON.stringify(get).includes('preserved'));
  const before=fs.readFileSync(dir+cfg,'utf8');
  a.equal(JSON.parse(before)[email].future,'preserved');
  await post('benefits/config',{email:'../bad@example.test'},400);
  await post('benefits/config',{email,bqTable:'invalid; query'},400);
  a.equal(fs.readFileSync(dir+cfg,'utf8'),before);
  console.log('PASS AGY quota shared refresh and isolated benefits settings');
};
