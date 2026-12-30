'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const part=(name,x,y)=>{
  const s=fs.readFileSync('hub/public/'+name+'.js','utf8');
  a(s.indexOf(y)>s.indexOf(x)&&s.indexOf(x)>=0);
  return s.slice(s.indexOf(x),s.indexOf(y));
};
const script=part('ui','let activation;','// ---------- Lightweight Estimate Dialog')+
  part('sidebar-ui','function sharedTermHistory(','window.confirmAndCloseTerm =');
async function test(){
  const b=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    for(const width of [320,1280]){
      const p=await b.newPage({viewport:{width,height:620}});
      p.setDefaultTimeout(4000);
      await p.route('**/*',r=>r.abort());
      const css=['styles','components'].map(k=>fs.readFileSync('hub/public/'+k+'.css','utf8')).join('\n');
      await p.setContent('<style>'+css+'</style><button id="open">종료</button>');
      await p.addScriptTag({content:script+'\n'+String.raw`
        const esc=s=>String(s).replaceAll('<','&lt;'), termLabel=t=>t.title;
        const state={terms:[{id:'8',startedAt:123,agent:'codex',title:'원격 작업',exited:null}]};
        window.calls=[];
        async function api(url){
          calls.push(url);
          if(window.fail)throw Error("unavailable");
          return {ok:true,protected:true,childCount:2,groups:[{name:'node',count:2,ramBytes:10485760}]};
        }
        function toast(msg){window.error=msg}
        document.getElementById('open').onclick=()=>confirmAndCloseTerm('8');
      `});
      const open=p.locator('#open'),modal=p.locator('dialog');
      await open.click();await modal.waitFor();
      a.match(await modal.innerText(),/node · 2개 · 10 MB/);
      a.equal(await modal.locator('button').count(),1);
      a(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth));
      await p.keyboard.press('Enter');await modal.waitFor({state:'detached'});
      await p.evaluate(()=>{window.fail=true});
      await open.click();
      a.equal(await p.evaluate(()=>window.error),'unavailable');
      const q='/api/term/children?id=8&startedAt=123';
      a.deepEqual(await p.evaluate(()=>window.calls),[q,q]);
      await p.close();
    }
    console.log('PASS protected summary, no close on failure, width 320/1280, Enter');
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
