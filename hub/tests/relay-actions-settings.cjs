'use strict';
const a=require('node:assert/strict');
module.exports=async ctx=>{
  const {q,hit,app,fits,reload}=ctx;
  await require('./relay-actions-tabs.cjs')(ctx);
  const save='#applyRow .primary';
  const enter=(name,v)=>q('#'+name).fill(v);
  for(const id of ['bird','duet','grok']){
    await hit('#'+id+'Toggle');
    a.ok(await q('#'+id+'Tab').isVisible());
    await hit('#'+id+'Toggle');
    a.ok(await q('#'+id+'Tab').isHidden());
  }
  await hit('#remote summary');
  await hit('#enabled');
  await hit('#enabled');
  a.match(await q('#scope').innerText(),/Muse 계정 3/);
  a.doesNotMatch(await q('#scope').innerText(),/닷/);
  await enter('port','4792');
  await hit('#remote summary');
  await hit('#prefDot');
  await hit(save);
  a.ok(await q('#port').evaluate(e=>!e.checkValidity()&&e===document.activeElement));
  await hit('#defaultPort');
  a.ok(await q('#port').evaluate(e=>e.checkValidity()&&e.value==='9443'&&e===document.activeElement));
  await q('#mode').selectOption('proxy');
  a.ok(await q('#nic').isHidden());
  await hit('#test');
  await q('#result:has-text("합성 닷")').waitFor();
  await enter('continuousReviews','2.5');
  await hit(save);
  a.ok(await q('#continuousReviews').evaluate(e=>!e.checkValidity()));
  a.match(await q('#reviewCost').innerText(),/1~30/);
  a.equal(app.actions.includes('apply'),false);
  await enter('continuousReviews','7');
  a.match(await q('#reviewCost').innerText(),/15개/);
  const hold=Promise.withResolvers();
  app.hold=hold.promise;
  try{
    await hit(save);
    await q('#result:text-is("처리 중…")').waitFor();
    for(const s of [save,'#test','#port','#continuousReviews'])a.ok(await q(s).isDisabled(),s);
  }finally{hold.resolve()}
  await q('#result:text-is("설정을 적용했습니다.")').waitFor();
  a.ok(await q(save).isEnabled());
  a.equal(app.actions.filter(x=>x==='apply').length,1);
  a.deepEqual(app.saved(),{config:{enabled:false,mode:'proxy',port:9443,address:'127.0.0.1',
    muse:true,dots:false,account:3,continuousReviews:7}});
  await reload('#configTab');
  a.equal(await q('#mode').inputValue(),'proxy');
  a.equal(await q('#continuousReviews').inputValue(),'7');
  a.equal(await q('#account').inputValue(),'3');
  a.equal(await q('#dots').isChecked(),false);
  a.equal(await q('#enabled').isChecked(),false);
  await fits(['nav','#commonPrefs','#settingsTabs']);
};
