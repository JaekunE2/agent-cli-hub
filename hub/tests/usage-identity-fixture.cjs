'use strict';
const a=require('node:assert/strict');
const rows=[
  ['codex','nova','Pro',71],
  ['codex','lumen','Plus',62],
  ['codex','Mira','Plus',53],
  ['codex','Mira','Pro',44],
  ['claude','Atlas','Max',35]
];
function account(id,label,local,plan,left,type='codex'){
  return {id,label,email:local+'@example.invalid',plan,provider:type==='codex'?'ChatGPT':'Claude',
    type,ok:true,source:id.startsWith('auto-')?'auto':'manual',meters:[{name:'Weekly',usedPercent:100-left}]};
}
// Failed probes can omit email. Keep an email-shaped label as the sole identity for one row.
const failed={provider:'ChatGPT',type:'codex',ok:false,error:'Fixture failed',meters:[]};
const accounts=[
  account('auto-codex','ChatGPT / Codex (이 PC)','nova','Pro',71),
  account('manual','nova@example.invalid','nova','Pro',71),
  {...failed,id:'label-only',label:' NOVA@example.invalid '},
  {...failed,id:'stale',label:'ChatGPT',email:' LUMEN@EXAMPLE.INVALID '},
  account('lumen','ChatGPT / Codex (이 PC)','lumen','Plus',62),
  account('orbit','Mira','orbit','Plus',53),
  account('echo','Mira','echo','Pro',44),
  account('lumen','Atlas','nova','Max',35,'claude')
];

async function setup(page){
  const order=page.viewportSize().width===390?[...accounts].reverse():accounts;
  await page.route(/\/api\/(usage|agy|codex|switch)(\/|\?|$)/,route=>{
    const path=new URL(route.request().url()).pathname;
    const json=path==='/api/usage'?{available:true,generatedAt:Date.now(),accounts:order}:
      {ok:true,account:{label:'Fixture'},groups:[],quota:{},swapAccounts:[],accounts:[],candidates:[]};
    return route.fulfill({json});
  });
}

async function identity(node,name,plan){
  const text=await node.innerText();
  a.match(text,new RegExp('\\b'+name+'\\b','i'));
  a.match(text,new RegExp('\\b'+plan+'\\b'));
  if(plan!=='Max')a.doesNotMatch(text,plan==='Pro'?/\bPlus\b/:/\bPro\b/);
  a.doesNotMatch(text,/Fixture failed|조회 실패|미연결/);
}
module.exports={setup,rows,identity};
