'use strict';
const sizes = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } };

async function frame(run) {
  const { page, incidents } = run;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  const capture = () => page.screenshot({ type: 'jpeg', quality: 80 });
  const bytes = await capture().catch(async error => {
    if (!error.message.includes('Unable to capture screenshot') || page.isClosed()) throw error;
    await require('node:timers/promises').setTimeout(150);
    return capture();
  });
  const image = bytes.toString('base64');
  return { image, ...page.viewportSize(), network:run.network?.snapshot(), ...(run.site?.dynamic && {port:new URL(run.site.origin).port}), overflow, incidents: incidents.slice(), selector: run.selector, count: run.actions.length };
}

async function play(page, action) {
  const target = page.locator(action.selector);
  if (action.type === 'click') await target.click();
  else {
    if (await target.evaluate(node=>node.type==='password' || node.autocomplete==='one-time-code')) throw Error('테스트할 수 없는 항목입니다.');
    await target.fill(action.text);
  }
}

async function check(run, expected, actions=run.actions) {
  if (typeof expected !== 'string' || !expected.trim() || expected.length > 200) throw Error('확인할 화면 문구를 입력하세요.');
  const { page, site } = run;
  const results = [];
  for (const [device, size] of Object.entries(sizes)) {
    if (run.cancelled) break;
    await page.setViewportSize(size);
    let error = '';
    run.progress={device,index:0,total:actions.length};
    const started=Date.now();
    try {
      if (!run.fresh) {
        if (site.dynamic) {
          await require('./preview-node').restartSite(site);
          await page.goto('about:blank');
        } else await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
      }
      run.fresh=false;
      await page.context().clearCookies();
      run.resetRequests();
      run.incidents.length = 0;
      if (!(await page.goto(site.url))?.ok()) throw Error('시작 화면 로드 실패');
      if (run.rules.size) await page.addStyleTag({ content: [...run.rules.values()].join('\n') });
      for (const [index, action] of actions.entries()) {
        run.progress={device,index:index+1,total:actions.length};
        if(run.pauseRequested) await require('./preview-takeover').boundary(run);
        run.network?.step(index+1);
        try { await play(page, action); }
        catch (e) {
          const cause=await require('./preview-diagnostics').explain(page,action,e);
          throw Error((index + 1)+'번째 '+(action.type==='fill'?'입력':'클릭')+' 실패 · '+cause);
        }
      }
      if(run.pauseRequested) await require('./preview-takeover').boundary(run);
      const label=page.getByText(expected.trim(),{exact:false}).first();
      try { await label.waitFor({state:'visible'}); }
      catch { throw Error('기대 문구 확인 실패'); }
      await run.network?.settle();
      if(!await label.isVisible())throw Error('기대 문구 확인 실패');
    } catch (err) { error = err.message.split('\n')[0].slice(0, 100); }
    const view = await frame(run);
    const passed = !error && !view.incidents.length && !view.overflow;
    results.push({ ...view, device, passed, error,elapsedMs:Date.now()-started });
  }
  return results;
}
module.exports = { check, frame, sizes };
