'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,check,touch})=>{
  const entries=['실행 결과 보고서','기록 도우미','작업 검색','문서 보관'].map((name,i)=>({
    key:'demo'+i,name,featured:true,tagline:'프로젝트별로 오늘의 작업을 확인합니다.',
    category:i%2?'개발 도구':'생산성',author:'Example',screenshots:i?[]:['/icon-192.png','/icon-512.png'],
  }));
  let status='error',installed=false;
  await p.route('**/api/apps-store',r=>r.fulfill({json:status==='error'?{}:{entries:status==='empty'?[]:entries}}));
  await p.route('**/api/apps-store/package',r=>{
    if(r.request().postDataJSON().digest)installed=true;
    return r.fulfill({json:{package:{...entries[0],id:'demo',installedId:installed?'demo':null,repo:'test/demo',version:'1.0',digest:'sample'}}});
  });
  await p.evaluate(()=>viewAppStore());
  await p.locator('#astRetry').waitFor();
  status='empty';
  await act('#astRetry');
  await act('#astAddSrc');
  await p.locator('[data-store-add]').waitFor();
  await p.keyboard.press('Escape');
  status='ready';
  await p.evaluate(()=>viewAppStore());
  await check('store','#ast',async()=>{
    a.ok(await p.locator('.ast-hero').evaluate(e=>{
      const b=e.getBoundingClientRect();
      const t=e.querySelector('.is-active h2').getBoundingClientRect();
      return t.top>=b.top&&t.right<=b.right;
    }));
  });
  await act('[data-slide="1"]');
  a.equal(await p.getAttribute('[data-slide="1"]','aria-selected'),'true');
  await act('[data-cat="생산성"]');
  a.equal(await p.locator('.ast-card').count(),2);
  await p.fill('#astQ','nothing');
  await p.locator('#astBody .ast-empty').waitFor();
  await p.fill('#astQ','보고서');
  await act('.ast-card');
  await act('[data-shot="0"]');
  await p.keyboard.press('ArrowRight');
  a.equal(await p.getAttribute('.ast-lightbox img','alt'),'스크린샷 2');
  await p.keyboard.press('Escape');
  await p.locator('.ast-lightbox').waitFor({state:'detached'});
  if(!touch)a.ok(await p.locator('[data-shot="0"]:focus').count());
  await act('.ast-get');
  await act('.m-body [data-close]');
  await p.locator('.app-modal').waitFor({state:'detached'});
  a.equal(installed,false);
  await act('.ast-get');
  await act('[data-store-install]');
  await p.locator('.ast-get[data-state=open]').waitFor();
  await p.locator('.app-modal').waitFor({state:'detached'});
  a.equal(installed,true);
  await act('#astHome');
  await require('./astra-settings-register.cjs')({p,act});
};
