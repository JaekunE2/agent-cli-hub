'use strict';
const a=require('node:assert/strict'),run=require('./phase-fixture.cjs');
run(()=>{},async({open})=>{
  for(const width of [1280,390]){
    let revoked=0,requested=[],enabled=true;
    const p=await open(width,page=>page.route('**/api/relay/**',r=>{
      const req=r.request(),url=new URL(req.url());
      if(url.pathname.endsWith('status'))return r.fulfill({json:{enabled,connected:true,devicesVerified:true,
        remoteVerified:true,canManage:true,relayUrl:'https://peer.invalid',devices:revoked?[]:[
          {id:'demo',role:'readonly',label:'모의 기기',expiresAt:Date.now()-10}]}});
      if(url.pathname.endsWith('pair-code')){
        requested.push(req.postDataJSON().role);
        return r.fulfill({json:{code:'000-000',expiresAt:Date.now()+1300,pairUrl:'https://peer.invalid/demo'}});
      }
      a.equal(req.method(),'DELETE');a.equal(url.searchParams.get('id'),'demo');revoked++;
      return r.fulfill({json:{ok:true}});
    }));
    const key=k=>p.keyboard.press(k),role=p.locator('[data-rl-role]');
    const issue=p.locator('[data-rl-pair-new]'),info=p.locator('[data-rl-pair-exp]');
    await p.evaluate(()=>openCHBookRelayDrawer());
    a.equal(await role.inputValue(),'readonly');
    await p.getByText('만료됨',{exact:true}).waitFor();
    await issue.click();await info.filter({hasText:'읽기 전용'}).waitFor();
    a.ok(await p.locator('.drw-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await info.filter({hasText:'만료됐습니다'}).waitFor();
    a.equal(await p.inputValue('[data-rl-pair-url]'),'');
    a.equal(await p.locator('[data-rl-copy-pair]').isVisible(),false);
    await role.focus();await key('ArrowDown');await key('Tab');await key('Enter');
    await info.filter({hasText:'전체 권한'}).waitFor();
    await p.click('[data-rl-refresh]');
    a.equal(await role.inputValue(),'full');
    a.deepEqual(requested,['readonly','full']);
    await p.click('[data-rl-revoke]');await key('Escape');
    a.equal(revoked,0);
    await p.click('[data-rl-revoke]');await key('Tab');await key('Enter');
    await p.getByText('등록된 외부 기기가 없습니다.').waitFor();
    a.equal(revoked,1);
    await key('Escape');
    console.log('PASS default read-only, explicit full, expiry, revoke',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
