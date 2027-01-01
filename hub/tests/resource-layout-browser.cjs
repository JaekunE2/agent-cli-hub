'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(f.url).origin?r.continue():r.abort());
    const errors=[],reads=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(4000);
    await page.goto(f.url+'/#home');
    const host=page.locator('#homeGroupResources');
    await host.waitFor();
    await page.evaluate(()=>{
      state.terms=[{id:'1',agent:'codex',exited:null,status:'busy'}];
      state.sessionGroups={groups:[{id:'g',name:'Agent Cli Hub 개발 환경'}],assignments:{'term:1':'g'}};
      state.groupMetrics={g:{cpuPct:33,netListenPorts:[3030,4578,12345],ramBytes:32e9,gpuMemMb:23456,diskBps:1234567,
        topProcs:[{name:'codex-code-mode-host',ramBytes:12345678}]}};
      document.querySelector('#homeGroupResources').innerHTML=homeGroupResourcesHTML();
    });
    for(const width of [960,901,900,656,541,540,320,260]){
      const clipped=await host.evaluate((el,w)=>{
        el.style.width=w+'px';
        const box=el.getBoundingClientRect();
        return [...el.querySelectorAll('.grp-res-row,.grp-res-val,.grp-res-sub,.grp-res-act button,.grp-res-title b,.sheet-hd')].filter(n=>{
          const rect=n.getBoundingClientRect();
          return rect.right>box.right+1||rect.left<box.left-1||n.scrollWidth>n.clientWidth+1;
        }).map(n=>n.className);
      },width);
      assert.deepEqual(clipped,[],String(width));
    }
    const action=host.locator('[data-hgrp-add-res]');
    const title=await action.getAttribute('title');
    await action.scrollIntoViewIfNeeded();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await action.hover();
    const tip=page.locator('.hub-hint');
    await tip.waitFor();
    assert.equal(await tip.textContent(),title);
    await page.keyboard.press('Escape');
    await tip.waitFor({state:'hidden'});
    assert.equal(await action.getAttribute('title'),title);
    await page.route('**/api/code/file?*',async route=>{
      reads.push(new URL(route.request().url()).searchParams.get('cwd'));
      await page.waitForTimeout(350);
      await route.fulfill({json:{ok:true,content:'const n=1;'}});
    });
    await page.evaluate(()=>{
      const a=document.createElement('a');
      a.className='filechip artlink';
      a.href='#';
      a.dataset.apath='test.js';
      a.title=a.textContent='test.js';
      a.style.cssText='position:fixed;top:16px;right:16px;z-index:90';
      document.body.append(a);
    });
    const link=page.locator('a.filechip[data-apath="test.js"]');
    await link.press('Enter');
    await page.getByText(/이 세션의 작업 폴더를 확인할 수 없습니다/).waitFor();
    assert.deepEqual(reads,[]);
    await page.evaluate(()=>{
      state.sel={kind:'term',id:'1'};
      state.terms[0].cwd='D:\\demo';
    });
    const response=page.waitForResponse(r=>r.url().includes('/api/code/file?'));
    await link.hover();
    await page.waitForRequest(r=>r.url().includes('/api/code/file?'));
    await page.mouse.move(400,80);
    await response;
    await page.waitForTimeout(70);
    assert.equal(await page.locator('.ux-code-peek:visible').count(),0);
    await link.hover();
    await page.locator('.ux-code-peek').waitFor();
    assert.equal(await tip.count(),0);
    await page.keyboard.press('Escape');
    await page.locator('.ux-code-peek').waitFor({state:'hidden'});
    assert.deepEqual(reads,['D:\\demo']);
    assert.deepEqual(errors,[]);
    console.log('PASS resource widths, hover and Escape');
  }finally{await browser.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
