const {chromium}=require('playwright');
(async()=>{const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});const b=await chromium.launch({args:['--disable-gpu']}); try{for(const width of [1280,390]){
const errors=[];const p=await b.newPage({serviceWorkers:"block",viewport:{width,height:850},reducedMotion:'no-preference'});p.setDefaultTimeout(3500);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,100))});
const assert=require('node:assert/strict');
await p.goto(f.url+'/?open=appearance');
await p.waitForFunction(()=>booted);
for(const style of ['default','sakuga']){
  await p.evaluate(s=>{applyStyle(s);hubMotion.setMotion('standard');hubVfx.setLevel('vivid')},style);
  for(const sel of width===390?['#mBtnNew']:['#btnSideNew','[data-side-new-project]','[data-hopen-new]']){
    const t=p.locator(sel).first();
    await p.mouse.move(1,1);
    await t.hover();
    await p.waitForTimeout(400);
    assert.equal(await t.evaluate(e=>getComputedStyle(e.querySelector('svg')).transform),'matrix(0, 1.1, -1.1, 0, 0, 0)');
    await t.evaluate(e=>e.addEventListener('click',ev=>{ev.stopImmediatePropagation();ev.preventDefault()},{once:true,capture:true}));
    await t.click();
    assert.equal(await t.evaluate(e=>e.querySelector('svg').getAnimations().filter(a=>a.id==='hub-glyph').length),1);
  }
}
const missing=await p.evaluate(async()=>{
  applyStyle('default');
  const buttons=Object.entries(UI_ICO).map(([name,icon])=>{
    const btn=document.createElement('button');
    btn.innerHTML=icon;
    btn.style.position='fixed';
    btn.style.left='-200px';
    document.body.append(btn);
    btn.onclick=e=>e.stopPropagation();
    return {btn,name};
  });
  const bad=[];
  for(const mode of ['standard','off']){
    hubMotion.setMotion(mode);
    for(const {btn} of buttons)btn.click();
    await new Promise(requestAnimationFrame);
    for(const {btn,name} of buttons){
      const animations=btn.getAnimations({subtree:true}).filter(a=>a.id==='hub-glyph');
      const expect=mode==='standard'&&!['copy','mic','send'].includes(name);
      if(!!animations.length!==expect||btn.querySelector('svg')?.dataset.hubIcon!==name)bad.push([mode,name]);
      animations.forEach(a=>a.cancel());
    }
  }
  buttons.forEach(({btn})=>btn.remove());
  return bad;
});
assert.deepEqual(missing,[]);
console.log('PASS',width,'add controls and icon catalog');
assert.deepEqual(errors,[]);
}}finally{await b.close();await f.close()}})().catch(e=>{console.error(e);process.exitCode=1})
