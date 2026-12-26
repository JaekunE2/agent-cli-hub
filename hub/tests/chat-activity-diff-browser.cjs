'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await browser.newPage();
    await p.goto(app.url);
    const result=await p.evaluate(()=>{
      const now=Date.now(), ended=now-2*3600000;
      const t={agent:'codex',exited:null,status:'idle',turnActive:false,
        turnEndedAt:ended,lastInputAt:ended-5000,lastOutputAt:now,lastActivityAt:now};
      const meta=changes=>termStatusMeta({...t,...changes},now);
      const div=document.createElement('div');
      const text='--- old\n+++ new\n@@ -1 +1 @@\n-abc\n+<img src=x>\n+def';
      div.innerHTML=md('```diff\n'+text+'\n```');
      document.body.append(div);
      const count=div.querySelector('.diff-counts');
      // The work card owns file counts. The turn footer only summarizes activity.
      const result=document.createElement('div');
      result.innerHTML=chatWorkCardHTML({id:'turn',checks:[],files:[
        {path:'demo.js',hasDiff:true,added:2,removed:1}
      ]},true)+HUB_UX.buildTurnFooterHTML({toolCount:1});
      return [
        meta({}).dormant,meta({lastInputAt:now}).dormant,meta({needsInput:true}).dormant,
        meta({turnActive:true,status:'busy'}).state,meta({agent:'shell'}).dormant,
        termActivityTs(t)===ended,
        count.textContent,div.querySelector('pre').textContent===text,
        div.querySelectorAll('img').length,
        getComputedStyle(div.querySelector('.pg-dl-add')).color!==getComputedStyle(div.querySelector('.pg-dl-del')).color,
        result.querySelector('.chat-work-summary .diff-counts').textContent,
        result.querySelector('.chat-work-file .diff-counts').textContent,
        result.querySelector('.turn-ux-meta').textContent.includes('도구 1건'),
        result.querySelectorAll('.turn-ux-foot .diff-counts').length
      ];
    });
    assert.deepEqual(result,[true,false,false,'busy',false,true,'+2 -1',true,0,true,'+2 −1','+2 −1',true,0]);
    console.log('PASS idle Codex redraws and diff markup');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
