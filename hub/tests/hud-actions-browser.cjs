'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
require('./hud-parity-registered.cjs')(async({dir,open,post,errors,events:calls,once,requests})=>{
    // Confirm the Windows mapping separately. Never send real media keys, device commands or clipboard input.
    const mapping=fs.readFileSync('scripts/native-core/src/bin/hub-server/device/control.rs','utf8');
    const key=Number(mapping.match(/\("play",\s*"재생 \/ 일시정지",\s*(\d+),/)?.[1]);
    assert.equal(key,179);
    let browser;
    for(const width of [320,390,1280]){
      calls.length=0;
      const page=await open(width,async p=>{
        await p.route('**/api/hud-control',route=>{
          const {target,action}=route.request().postDataJSON();
          if(target==='pc' && ['list','sync','profile'].includes(action))return route.fallback();
          if(target!=='pc'||action!=='play')return route.abort();
          calls.push(key);
          return route.fulfill({json:{ok:true,message:'play'}});
        });
      },width<500);
      browser=page.context().browser();
      await page.setViewportSize({width,height:740});
      await page.route('**/api/relay/status',r=>r.fulfill({json:{connected:true,fixedUrl:'https://relay.example/h/example'}}));
      await page.evaluate(()=>{
        const holder=document.createElement('div');
        holder.style.cssText='position:fixed;inset:0;z-index:9999';
        document.body.append(holder);
        const pc=document.createElement('div');
        pc.id='hud-demo';
        holder.append(pc);
        mountHudControls(pc);
      });
      const panel=page.locator('.hud-control');
      await page.locator('#hud-demo').evaluate(async el=>{
        const f=document.createElement('iframe');
        el.append(f);
        f.contentDocument.body.innerHTML='<input id="wake" value="시그널,허브"><img id="picture">';
        const img=f.contentDocument.querySelector('img');
        img.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle r="16"/></svg>');
        await img.decode();
      });
      await panel.getByText('워치 동기화').click();
      await page.click('.hub-confirm [value=ok]');
      await panel.getByText(/허브 설정 받기/).waitFor();
      const synced=await (await post('hud-control',{target:'pc',action:'profile'})).json();
      assert.equal(synced.word,'시그널');
      assert(synced.portrait.length>0);
      await panel.getByText('재생 / 일시정지').click();
      await page.locator('#hud-demo iframe').evaluate(f=>{f.src='about:blank'});
      await panel.locator('[data-target=phone]').click();
      assert(await page.locator('#hud-demo').isHidden());
      assert.doesNotMatch(await panel.innerText(),/ADB|USB|디버깅/i);
      assert.equal(await panel.locator('select').count(),0);
      assert.doesNotMatch(await panel.innerText(),/DroidDive|Gemini|연결 앱/);
      assert(await panel.locator('[data-copy]').isHidden());
      const web=panel.locator('[data-web-hud]');
      await web.click();
      assert(await page.locator('#hud-demo').isVisible());
      assert.equal(await web.getAttribute('aria-expanded'),'true');
      await web.click();
      assert(await page.locator('#hud-demo').isHidden());
      await panel.getByText('Android 앱 연결 설정').click();
      await panel.getByText(/릴레이 연결됨/).waitFor();
      assert.equal(await panel.locator('[data-apk]').getAttribute('href'),'/api/webapps/hud-studio/view/signal-hud-android.apk');
      const prior=requests.filter(url=>url==='/channel').length;
      once(res=>res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({
        state:'work',rev:'one',steps:[],notice:''
      })));
      await panel.getByText('아래로 스크롤').click();
      await panel.getByText('진행 중인 요청을 먼저 확인하세요.').waitFor();
      assert.equal(requests.filter(url=>url==='/channel').length,prior+1);
      assert.deepEqual(calls,[179]);
      await panel.getByText('아래로 스크롤').click();
      await panel.getByText(/인식한 동작 · 스크롤 · 미실행/).waitFor();
      assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await panel.locator('[data-target=pc]').click();
      await panel.getByText('PC 상태 확인').waitFor();
      assert(!await page.locator('#hud-demo').evaluate(el=>el.hidden));
      assert.deepEqual(calls,[179,'home','phone']);
      assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
      console.log('PASS HUD',width);
      await page.close();
    }
    const mobile=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
    const root='https://hud.invalid/h/demo/';
    mobile.on('pageerror',e=>errors.push(e.message));
    const mock='a'.repeat(32),links=[];
    await mobile.route('**/*',r=>{
      const url=r.request().url();
      if(url===root)return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body><script>const hubRelayPrefix="/h/demo";window.HUB_HUD_LINK=true;function hubWebAppBase(id){return hubRelayPrefix+"/app-"+id+"/relay-session"}</script><script src="./hud.js"></script></body>'});
      if(url===root+'hud.js')return r.fulfill({path:dir+'/public/android-test-ui.js'});
      if(url===root+'_hud/link'){
        const id=r.request().headers()['x-hud-approve'];
        links.push(id);
        return r.fulfill({json:id==='pending'?{requests:[{label:'123456',id:mock}]}:{approved:true}});
      }
      return r.abort();
    });
    mobile.setDefaultTimeout(3500);
    await mobile.goto(root+'#signal-hud-connect');
    const pick=mobile.getByRole('button',{name:'123456 연결'});
    await pick.waitFor();
    assert.deepEqual(links,['pending']);
    await pick.tap();
    await mobile.getByText(/연결을 승인했습니다/).waitFor();
    assert.deepEqual(links,['pending',mock]);
    assert.equal(mobile.url(),root);
    assert.equal(mobile.context().pages().length,1);
    const fallback=root+'#signal-hud-install';
    assert.ok(await mobile.locator('#hud-connect [data-install]').isVisible());
    assert.match(await mobile.locator('#hud-connect [data-install]').getAttribute('href'),/\/app-hud-studio\/[^/]+\/signal-hud-android\.apk$/);
    console.log('PASS existing mobile session approves matching HUD request without navigation');
    await mobile.locator('#hud-connect .ghost').tap();
    await mobile.locator('#hud-connect').waitFor({state:'detached'});
    await mobile.evaluate(url=>{
      const a=document.createElement('a');
      a.href=url;a.target='_blank';a.textContent='APK';a.id='chat-download';
      document.body.append(a);
    },fallback);
    const pages=mobile.context().pages().length;
    await mobile.locator('#chat-download').tap();
    await mobile.locator('#hud-connect [data-install]').waitFor();
    assert.equal(mobile.context().pages().length,pages);
    assert.equal(mobile.url(),root);
    console.log('PASS Hub install stays in the current authenticated tab');
    assert.deepEqual(errors,[]);
    await mobile.close();
}).catch(e=>{console.error(e.message.split('Call log')[0].split('?')[0],e.stack?.match(/hud-actions-browser\.cjs:\d+/)?.[0]);process.exitCode=1});
