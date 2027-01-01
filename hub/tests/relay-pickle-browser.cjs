const {chromium}=require('playwright');
(async()=>{const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});const b=await chromium.launch({args:['--disable-gpu']}); try{for(const width of [1280,390]){
const errors=[];const p=await b.newPage({serviceWorkers:"block",viewport:{width,height:850},reducedMotion:'no-preference'});p.setDefaultTimeout(3500);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,100))});
await p.route('**/*',async r=>{
  const {origin,pathname}=new URL(r.request().url());
  if(origin!==f.url)return r.abort();
  if(pathname==='/api/apps')return r.fulfill({json:{apps:[{id:'ai-relay',aiRelay:true}]}});
  if(pathname==='/api/plugins/pickle')return r.fulfill({json:{items:[],files:[],sessions:{mode:'off',reqs:[]}}});
  if(pathname==='/api/dots/app')return r.fulfill({contentType:'text/html',body:'Dot'});
  if(pathname==='/plugins/pickle/ui.js')return r.fulfill({path:require.resolve('../plugins/pickle/ui.js')});
  if(pathname!=='/'&&pathname!=='/hub-ops-ui.js')return r.continue();
  const response=await r.fetch(),body=await response.text();
  // Register Pickle before the relay dock detects available panes on the fixture port.
  return r.fulfill({response,body:pathname==='/'?
    body.replace('<script src="/plugin-host.js"></script>','$&<script src="/plugins/pickle/ui.js"></script>'):
    body.replace("'localhost:7777'",JSON.stringify(new URL(f.url).host))});
});
await p.addInitScript(()=>{window.HUB_NATIVE_WEB_APPS=true;localStorage.setItem('dots.float.pane','pickle')});
await p.goto(f.url+'/?open=appearance&t=fixture');await p.waitForFunction(()=>booted);
await p.waitForFunction(()=>window.openRelayFloat!=null);
const assert=require('node:assert/strict');
const dock=p.locator('#aiChatDock'),chat=p.locator('#pkQuickChat textarea'),panel=p.locator('#dotsFloat .df-panel');
const before=await p.evaluate(()=>state.sel?.kind);
await dock.click();await chat.fill('draft');
await p.click('#dotsFloat [data-pane=dot]');
assert.equal(await chat.isVisible(),false);
await p.click('#dotsFloat [data-pane=pickle]');
assert.equal(await chat.inputValue(),'draft');
await chat.focus();await p.keyboard.press('Escape');
await panel.waitFor({state:'hidden'});
await dock.focus();await p.keyboard.press('Enter');
await chat.waitFor();
assert.equal(await chat.inputValue(),'draft');
assert.equal(await p.evaluate(()=>state.sel?.kind),before);
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
await p.click('[data-df-full]');
await panel.waitFor({state:'hidden'});
await p.locator('#pkFloatBtn').waitFor({state:'attached'});
assert.equal(await p.locator('#pkFloatBtn').textContent(),'AI 릴레이 팝업');
await p.evaluate(()=>document.querySelector('#pkFloatBtn').click());
await chat.waitFor();
assert.equal(await chat.inputValue(),'draft');
console.log('PASS',width,'Pickle popup, draft, tabs, keyboard and full view');
assert.deepEqual(errors,[]);
}}finally{await b.close();await f.close()}})().catch(e=>{console.error(e);process.exitCode=1})
