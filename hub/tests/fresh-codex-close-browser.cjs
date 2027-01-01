const {chromium}=require('playwright');
(async()=>{const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});const b=await chromium.launch({args:['--disable-gpu']}); try{for(const width of [1280,390]){
const errors=[];const p=await b.newPage({serviceWorkers:"block",viewport:{width,height:850},reducedMotion:'no-preference'});p.setDefaultTimeout(3500);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,100))});
const assert=require('node:assert/strict');
await p.goto(f.url+'/?open=appearance');
await p.waitForFunction(()=>booted);
const results=await p.evaluate(async()=>{
  const t={id:'927',agent:'codex',title:'codex',lastInputAt:0,startedAt:321,status:'unknown',exited:null};
  const labels=[termLabel(t),termLabel({...t,customTitle:'내 터미널'})];
  const calls=[];
  const original={api,refreshOverview,refreshRecent,toast};
  try{
    const children={ok:true,protected:true,freshCodex:true,groups:[{name:'node',count:3}]};
    api=async (url,opts)=>{if(url.startsWith('/api/term/children?'))return children;
      if(url==='/api/term/close'){calls.push(opts.body);return {ok:true}}return original.api(url,opts)};
    refreshOverview=refreshRecent=toast=()=>{};
    state.terms.push(t);
    const saved=window.confirmHubAction;
    try{
      window.confirmHubAction=async opts=>!opts.infoOnly;
      for(const flags of [{partial:true},{freshCodex:false},{freshCodex:true}]){
        children.partial=false;Object.assign(children,flags);
        await confirmAndCloseTerm(t.id);
        if((children.partial||!children.freshCodex)&&calls.length)throw Error('unverified close');
      }
    }finally{window.confirmHubAction=saved}
  }finally{state.terms=state.terms.filter(x=>x!==t);({api,refreshOverview,refreshRecent,toast}=original)}
  return {labels,calls};
});
assert.deepEqual(results.labels,['새 Codex 터미널 · t:927','내 터미널']);
assert.deepEqual(results.calls,[{id:'927',startedAt:321,killChildren:false,expectedSessionId:null}]);
console.log('PASS',width,'fresh Codex close, label and guards');
assert.deepEqual(errors,[]);
}}finally{await b.close();await f.close()}})().catch(e=>{console.error(e);process.exitCode=1})
