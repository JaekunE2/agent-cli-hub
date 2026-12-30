'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
exports.setup=(dir,config,url)=>{
  const page=dir+'/demo.html';
  fs.writeFileSync(page,'<h1>LLM demo</h1>');
  config.webApps=[
    {id:'local',label:'Local',url:url+'/app'},
    {id:'llm',label:'Demo',url,page,bridge:'llm-web-bridge.js'},
    {id:'unsafe',url:'http://localhost:7777'},
    {id:'foreign',url:'https://example.invalid/app'},
  ];
  fs.mkdirSync(dir+'/data',{recursive:true});
  fs.writeFileSync(dir+'/data/apps.json',JSON.stringify({apps:[{type:'url',id:'store',name:'Store',entryUrl:url+'/home'}]}));
  config.dooray={calendarFile:dir+'/calendar-export.json',calendars:{team:'all'},me:'은성'};
  fs.writeFileSync(config.dooray.calendarFile,JSON.stringify({
    calendars:[{id:1,name:'team'}],events:['일정','[은성] 외근','[타인] 외근'].map((subject,id)=>({
      id,subject,calendarId:1,startedAt:'2026-01-01T10:30:00'
    }))
  }));
};
exports.run=async({dir,key,api,base,fake})=>{
  const get=(route,status=200,opts={})=>api(null,status,{},{...opts},route);
  const events=await get('calendar');
  a.equal(events.items.filter(v=>v.kind==='dooray').length,2);
  const {apps}=await get('webapps');
  a.deepEqual(apps.map(a=>a.id),['local','llm','store']);
  a.ok(!JSON.stringify(apps).includes(dir));
  await get('webapps',403,{'x-real-ip':'192.0.2.1'});
  await get('webapps/unsafe/view/',404);
  const view=await fetch(base+'/api/webapps/local/view/',{headers:{'x-token':key}});
  const html=await view.text();
  a.equal(view.status,200);
  a.ok(!html.includes(key)&&html.includes('credentialless')&&html.includes('http://localhost:'));
  await get('webapps/local/bridge/tags',403);
  await get('webapps/llm/bridge/shell',400);
  await require('./native-plugins-app-browser.cjs')(base,key);
  for(const req of fake.calls){
    a.ok(!req.headers['x-token']&&!req.headers.cookie&&!req.headers.authorization);
    a.ok(!req.url.search);
  }
  fs.writeFileSync(dir+'/data/apps.json','{"apps":[]}');
  a.equal((await get('webapps')).apps.length,2);
  console.log('PASS Dooray, local registry changes, sandbox, blocked origin & isolated model bridge');
};
