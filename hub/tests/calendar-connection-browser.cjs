'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  let auth=0, release;
  const sync=[];
  const held=new Promise(done=>release=done);
  const google={configured:true,connected:true,needsReauth:true,error:'invalid_grant'};
  const ms={connected:true,lastSync:new Date().toISOString()};
  const site=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(!url.pathname.startsWith('/api/calendar'))return false;
    const send=o=>res.end(JSON.stringify(o));
    if(url.pathname.endsWith('/auth')){auth++;send({url:'https://accounts.google.com/fixture'});}
    else if(url.pathname.endsWith('/sync')){
      sync.push(url.pathname);
      await held;
      google.error=null;
      send({ok:true,primary:3});
    } else send({items:[],google,ms});
    return true;
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:320,height:700},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(7000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(site.url+'/?t=fixture#calendar');
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>select({kind:'calendar'}));
    const warning=p.locator('.cal-warning');
    await warning.waitFor();
    for (const width of [320,390,1280]){
      await p.setViewportSize({width,height:700});
      assert.ok(await warning.evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().bottom<innerHeight));
    }
    assert.doesNotMatch(await p.locator('.calmain').innerText(),/구글: 연결됨/);
    await p.evaluate(()=>{
      window.open=()=>null;
      Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>window.copied=true}});
    });
    assert.equal(auth,0);
    await p.click('[data-cal=reauth]');
    await p.waitForSelector('[data-open-google]');
    assert.equal(await p.evaluate(()=>!!window.copied),false);
    await p.evaluate(()=>{
      window.open=()=>({document:{createElement:()=>({click:()=>window.opened=true})}});
    });
    await p.click('[data-open-google]');
    assert.equal(await p.evaluate(()=>window.opened),true);
    assert.equal(auth,1);
    Object.assign(google,{needsReauth:false,error:'토큰 갱신 실패: offline'});
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await p.waitForSelector('[data-cal=gsync]');
    assert.match(await warning.textContent(),/동기화 실패/);
    await p.click('[data-cal=gsync]');
    await p.evaluate(()=>calSyncAll());
    assert.match(await p.locator('[data-cal-connection]').textContent(),/동기화 중/);
    release();
    await p.waitForFunction(()=>!CAL.syncing);
    assert.deepEqual(sync,['/api/calendar/google/sync']);
    assert.equal(auth,1);
    assert.equal(await warning.count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS calendar reauth, retry only failed provider, no duplicate sync');
  }finally{release();await b.close();await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
