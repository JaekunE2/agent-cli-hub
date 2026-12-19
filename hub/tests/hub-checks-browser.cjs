'use strict';
const assert=require('node:assert/strict');
const { chromium }=require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async()=>{
  let saved;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    let input;
    if(req.method==='POST'){
      let body='';for await(const b of req)body+=b;
      if(body)input=JSON.parse(body);
    }
    if(url.pathname==='/api/projects/version-release' && input)saved=input;
    const result={
      '/api/projects/version-release':{local:true,revision:1,checks:[{id:'t',status:'pass'}],confirmedAt:saved?Date.now():0},
      '/api/session/edit-overlaps':{overlaps:[{path:'file.js',agents:['codex','claude']}]},
      '/api/local-llm/servers':{steps:[{name:'read_file',status:'ok'},{name:'apply_patch',status:'invalidArgs'}]},
    }[url.pathname];
    if(!result)return false;
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(result));return true;
  });
  let browser;
  try{
    browser=await chromium.launch({args:['--disable-gpu']});
    const p=await browser.newPage({viewport:{width:390,height:820}});
    p.setDefaultTimeout(6500);
    await p.goto(app.url+'/?t=fixture');
    await p.evaluate(()=>{
      const host=document.body.appendChild(document.createElement('div'));
      const panel=openDrawer({title:'Tools',bodyHTML:'<div id="checks"></div>'});
      const area=panel.querySelector('#checks');
      area.append(host);
      mountLocalCompatibility(area,[{id:'internal',label:'Local',models:['demo']}],{});
      return window.showEditOverlaps(host,'/repo');
    });
    await p.locator('#checks summary').click();
    await p.getByText(/file\.js.*codex/).first().waitFor();
    await p.click('[data-check-tools]');
    await p.getByText(/읽기 성공.*패치 오류/).waitFor();
    await p.keyboard.press('Escape');
    await p.evaluate(()=>openProjectRelease({id:'p',revision:1,tasks:[{id:'t',stage:'done'}],
      scope:{number:'1.0',version:{number:'1.0',completedCommit:'a'.repeat(40)}}}));
    await p.click('[data-release=record]');
    await p.getByText('배포 확인 취소').waitFor();
    assert.equal(saved.confirmed,true);
    console.log('PASS overlap, per-tool result and version-specific confirmation');
  }finally{await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
