'use strict';
const a=require('node:assert/strict');
module.exports=async({browser,base,remote,key})=>{
  for(const width of [1280,360]){
    const p=await browser.newPage({viewport:{width,height:800},serviceWorkers:'block'});
    const errors=[];
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>errors.push(e.name));
    await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await p.routeWebSocket('**/*',w=>new URL(w.url()).host===new URL(base).host?w.connectToServer():w.close());
    await p.goto(base+'/?open=appearance&t='+key,{waitUntil:'domcontentloaded',timeout:20000});
    await p.locator('.settings-index [aria-controls="settings-sgCHBook"]').click();
    const open=async id=>{
      const btn=p.locator('#'+id+' button').first();
      if(await btn.getAttribute('aria-expanded')!=='true')await btn.click();
    };
    await open('sgCHBook');
    await p.waitForSelector('#chbAdapter:enabled');
    if(width===1280){
      await p.fill('#chbUrl',remote);
      await p.fill('#chbName','Test Hub');
      const [r]=await Promise.all([
        p.waitForResponse(r=>r.url()===base+'/api/chbook/preview',{timeout:12000}),
        p.click('#chbPreview')
      ]);
      a.equal(r.status(),200);
      a.ok((await r.json()).channels.some(row=>row.titles.includes('Test Board')));
      await p.locator('#chbookSettings [role=status]').filter({hasText:'Test Board'}).waitFor();
      await p.click('#chbSave');
      await p.locator('#chbStatus').filter({hasText:'연결되었습니다'}).waitFor();
    }else{
      a.equal(await p.inputValue('#chbUrl'),remote);
      a.equal(await p.inputValue('#chbName'),'Test Hub');
    }
    await open('sgAppStore');
    const form=p.locator('#catalogAdapter');
    if(width===1280){
      await form.locator('select').selectOption('items');
      await form.locator('input').fill(remote+'/catalog');
      await form.locator('[data-preview]').click();
      await form.getByText(/검사 완료.*Test Store/).waitFor();
      await form.locator('[type=submit]').click();
      await form.getByText(/저장 완료/).waitFor();
    }
    await form.locator('[data-catalog-list] button').filter({hasText:remote}).click();
    a.equal(await form.locator('select').inputValue(),'items');
    a.equal(await form.locator('input').inputValue(),remote+'/catalog');
    a.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    a.deepEqual(errors,[]);
  }
};
