'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');

module.exports=async({p,q,cwd,lab})=>{
  const count=q('[data-count]').filter({hasText:'기록한 동작 1개'});
  await q('[data-views] img').click();
  await count.waitFor();
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>booted);
  await lab(true);
  await p.getByRole('button',{name:/이어서 열기/}).click();
  await count.waitFor();
  const summary=q('summary').filter({hasText:'에이전트 실행 및 최근 검증 기록'});
  await summary.click();
  await q('[data-check] input').fill('42');
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  const hold=async route=>{
    if(route.request().postDataJSON()?.op==='frame')await gate;
    return route.fallback();
  };
  await p.route('**/api/preview',hold);
  const close=q('[data-op=close]');
  try{
    await q('[data-check] button').click();
    const results=q('[data-results] figcaption');
    await results.nth(1).waitFor();
    a.match(await results.first().innerText(),/PC · 1280 × 800 · 통과/);
    a.match(await results.nth(1).innerText(),/모바일 · 390 × 844 · 통과/);
    a(await close.isDisabled());
    await p.keyboard.press('Escape');
    a(await close.isVisible());
  }finally{release()}
  await close.click();
  const video=q('[data-videos] a').first();
  await video.waitFor();
  const [mime,size,magic]=await video.evaluate(async el=>{
    const blob=await(await fetch(el.href)).blob();
    return [blob.type,blob.size,new DataView(await blob.arrayBuffer()).getUint32(0)];
  });
  a.equal(mime,'video/webm');
  a(size>1024);
  a.equal(magic,0x1a45dfa3);
  await summary.click();
  const replay=p.getByRole('button',{name:'같은 동작 재검증'}).first();
  const file=cwd+'/index.html',initial=fs.readFileSync(file);
  fs.appendFileSync(file,'<script>throw new TypeError("omit-private-demo")</script>');
  try{
    await replay.click();
    await q('[data-reports] button').first().filter({hasText:'재검증 · 실패'}).waitFor();
    await p.getByRole('button',{name:'실패 단계와 오류를 채팅 초안에 넣기'}).waitFor();
    a.doesNotMatch(await q('[data-reports] ~ .views').innerText(),/omit-private-demo/);
  }finally{fs.writeFileSync(file,initial)}
  await replay.click();
  await q('[data-reports] button').first().filter({hasText:'재검증 · 통과'}).waitFor();
  await q('[data-reports] ~ .views figcaption').filter({hasText:'통과'}).nth(1).waitFor();
  await p.keyboard.press('Escape');
  await p.locator('.preview-lab').waitFor({state:'detached'});
};
