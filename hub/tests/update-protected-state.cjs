'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('path'),cp=require('node:child_process');
const git=cp.execFileSync('where.exe',['git'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/)[0];
require('./phase-fixture.cjs')(cwd=>{
 const proc=(...args)=>cp.execFileSync(git,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true}).trim();
 proc('init','-b','main');proc('config','user.name','Fixture');proc('config','user.email','fixture@example.invalid');
 proc('config','commit.gpgsign','false');proc('config','tag.gpgsign','false');proc('config','core.autocrlf','false');
 const file=cwd+'/data/hub-update.json', orig=JSON.stringify({available:{version:'2.0.0',tag:'v2.0.0'}});
 fs.writeFileSync(file,orig);
 fs.writeFileSync(cwd+'/.gitignore','*\n!VERSION\n');
 const ver=v=>fs.writeFileSync(cwd+'/VERSION',v+'\n');
 ver('1.0.0');proc('add','-f','VERSION','data/hub-update.json');proc('commit','-m','start');
 const head=()=>proc('rev-parse','HEAD'),old=head();
 ver('2.0.0');proc('add','VERSION');
 proc('tag','v2.0.0',proc('commit-tree',proc('write-tree'),'-p',old,'-m','release'));
 ver('1.0.0');proc('add','VERSION');
 proc('remote','add','origin',cwd);
 return {head,old,file,orig,proc};
},async({data:{head,old,file,orig,proc},post})=>{
 a.equal(proc('status','--porcelain'),'');
 const res=await post('system/update/apply',{tag:'v2.0.0'});
 a.equal(res.status,409);
 a.ok(fs.readFileSync(file,'utf8')===orig,'tracked update state must stay byte-identical');
 a.equal(head(),old);
 a.equal(proc('status','--porcelain'),'');
 console.log('PASS tracked update state blocked before writing a checkpoint');
},{gitDir:path.dirname(git)}).catch(e=>{console.error(e.message.slice(0,105));process.exitCode=1});
