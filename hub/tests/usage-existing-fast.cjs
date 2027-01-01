'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const phase=require('./phase-fixture.cjs');
const model='fixture-fast',plain='fixture-plain';
function seed(dir){
  fs.mkdirSync(dir+'/.codex',{recursive:true});
  const models=[model,plain].map(slug=>({slug,visibility:'list',
    additional_speed_tiers:slug===model?['fast']:[],supported_reasoning_levels:[{effort:'high'}]}));
  fs.writeFileSync(dir+'/.codex/models_cache.json',JSON.stringify({models}));
  const card={agent:'codex',account:'',model:'',effort:''};
  const cwd=dir+'/project';
  fs.mkdirSync(cwd);
  const projects=[{id:'fixture',name:'demo',cwd,agent:'codex',goal:'test',revision:3,execution:{card},tasks:[],termIds:[]}];
  const key='a'.repeat(32);
  projects.push({id:'blocked',name:'approval',cwd,agent:'codex',goal:'check',revision:1,model,serviceTier:'fast',
    decisions:'updated',tasks:[{id:'a',title:'Check',stage:'planned',after:[],writePaths:[],leaderTurnId:key}],termIds:[]});
  const links={blocked:{leaderTurns:[{id:key,decisionVersion:'old'}]}};
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects,links}));
  fs.writeFileSync(dir+'/codex.cmd',['@echo off','if "%1"=="exec" goto plan','echo %* >> "%~dp0card.log"',
    '"'+process.execPath+'" -e "console.log(\'esc to interrupt\');setTimeout(()=>{},4000)"','exit /b',
    ':plan','echo %* >> "%~dp0plan.log"','"'+process.execPath+'" "%~dp0plan.cjs"'].join('\r\n')+'\r\n');
  fs.writeFileSync(dir+'/plan.cjs',`const fs=require('node:fs');
    if(!process.cwd().includes('hub-select-')||!fs.existsSync('schema.json'))throw Error('Fixture required');
    fs.writeFileSync('output.json',JSON.stringify({tasks:[{title:'review',detail:'inspect',kind:'dev',
      checks:['confirm'],writePaths:[],after:[]}]}));`);
  return cwd;
}
phase(seed,async({dir,data:cwd,open,post})=>{
  await require('./usage-existing-fast-browser.cjs')(open,model,plain);
  await require('./usage-existing-fast-runtime.cjs')({post,dir,cwd,model,plain});
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
