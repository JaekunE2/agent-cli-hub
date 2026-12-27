'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
module.exports=async function testWindows(run,width=390,height=780){
  const {app}=await require('./chat-session-fixture')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await browser.newPage({viewport:{width,height},isMobile:width<760,hasTouch:width<760});
    p.setDefaultTimeout(5500);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const log={lists:[],shots:[],captures:[],writes:[],terms:[],windows:Array.from({length:12},(_,i)=>({
      hwnd:i+1,pid:100+i,exe:'Demo.exe',title:'테스트 작업 창 '+(i+1),linked:true,closable:true,rect:{width:900,height:650}
    }))};
    await p.route('**/api/**',async r=>{
      const req=r.request(),url=new URL(req.url()),q=url.searchParams;
      if(req.method()==='POST'&&['/api/term/windows','/api/window/focus'].includes(url.pathname)){
        log.writes.push(req.postDataJSON());
        return r.fulfill({json:{ok:true,closeRequested:true}});
      }
      if(url.pathname==='/api/term/windows'){
        log.lists.push(Object.fromEntries(q));
        if(log.list)return log.list(r);
        return r.fulfill({json:{ok:true,windows:log.windows,terminals:log.terms}});
      }
      if(url.pathname==='/api/window/shot'){
        log.shots.push(Number(q.get('hwnd')));
        log.captures.push(Object.fromEntries(q));
        if(log.shot)return log.shot(r);
        return r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NkYGAwAgAAgwAzn5fIXwAAAABJRU5ErkJggg==','base64')});
      }
      return r.continue();
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.locator('[data-chat-prompt]:visible').first().waitFor();
    const open=async()=>{
      const tab=p.locator('#bar [data-dock-toggle="windows"]');
      if(await tab.isVisible()) return tab.click();
      await p.locator('#bar [data-session-views]').click();
      await p.getByRole('menuitem',{name:'연결된 창'}).click();
    };
    await run(p,log,open);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();await app.close()}
};
