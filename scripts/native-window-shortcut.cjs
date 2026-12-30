'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('hub/public/app.js','utf8');
const start=code.indexOf('function shortcutWindowTerm(');
const end=code.indexOf('}, true);',start);
a.ok(start>=0&&end>start);
const parent={id:'11',sessionId:'same',startedAt:100,agent:'claude',exited:null};
const other={...parent,id:'10',agent:'codex'};
const child={id:'12',windowParent:{termId:'11',sessionId:'same'},parentStartedAt:100,exited:null};
const sibling={...child,id:'13',windowParent:{termId:'10',sessionId:'same'}};
async function open(terms,refresh=()=>{}){
  const state={terms,sel:{kind:'term',id:parent.id}};
  const result={};
  const context={state,$:()=>null,document:{addEventListener:(_,f)=>context.press=f},viewGen:1,
    resolveTermSessionId:t=>t?.sessionId,currentViewCwd:()=>'/test',terminalShortcutShell:()=>'cmd',
    refreshOverview:()=>refresh(state),toast:m=>result.toast=m,
    api:async(_,input)=>{result.body=input.body;return child},
    window:{ACH_DOCK:{openWindowTerminal:t=>result.id=t.id,refreshWindows(){}}}};
  vm.runInNewContext(code.slice(start,end+9),context);
  await context.press({code:'Backquote',ctrlKey:true,shiftKey:true,preventDefault(){},stopPropagation(){}});
  return result;
}
module.exports=async()=>{
  const rows=[parent,other,sibling,child];
  a.deepEqual(await open(rows),{id:child.id});
  const next=await open([parent,other,sibling,{...child,parentStartedAt:99},{...child,parentStartedAt:null}]);
  a.equal(next.body.parentTermId,parent.id);
  a.equal(next.body.parentStartedAt,parent.startedAt);
  const stale=await open(rows,s=>s.terms=[{...parent,startedAt:101},child]);
  a.ok(stale.toast&&!stale.body&&!stale.id);
  const detached={...child,windowParent:{sessionId:'same'}};
  a.deepEqual(await open([parent,detached]),{id:child.id});
  console.log('PASS app shortcut chooses exact terminal, skips stale parent and respects session-only shell');
};
if(require.main===module)module.exports();
