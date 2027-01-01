'use strict';
const a=require('node:assert/strict');
async function measure(p,label){
  const item=p.locator('.msg-live .chat-working-pill:visible').filter({hasText:label});
  await item.waitFor();
  for(const theme of ['light','dark'])for(const zoom of [1,1.25,1.5]){
    await p.evaluate(async({theme,zoom})=>{
      applyTheme(theme);
      document.documentElement.style.zoom=zoom;
      await document.fonts.ready;
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    },{theme,zoom});
    await item.scrollIntoViewIfNeeded();
    const r=await item.evaluate(el=>{
      const [box,title,text]=[el,el.parentElement,el.querySelector('.chat-working-text')].map(n=>n.getBoundingClientRect());
      const inside=(b,c)=>b.top<=c.top+.5&&b.left<=c.left+.5&&b.right>=c.right-.5&&b.bottom>=c.bottom-.5;
      const border=['Top','Right','Bottom','Left'].every(side=>parseFloat(getComputedStyle(el)['border'+side+'Width'])>0);
      const clipping=[];
      for(let n=el.parentElement;n;n=n.parentElement){
        if(getComputedStyle(n).overflow!=='visible'&&!inside(n.getBoundingClientRect(),box))clipping.push(n.className);
      }
      const next=el.parentElement.nextElementSibling?.getBoundingClientRect();
      return [document.documentElement.dataset.theme,border,inside(title,box),inside(box,text),clipping,
        box.left>=0&&box.right<=innerWidth+1,box.top>=0&&box.bottom<=innerHeight+1,!next?.height||next.top>=box.bottom-.5];
    });
    a.deepEqual(r,[theme,true,true,true,[],true,true,true],JSON.stringify({label,width:p.viewportSize().width,theme,zoom,r}));
  }
  console.log('PASS live badge border and no overlap',label,p.viewportSize().width);
}
async function run(){
  await require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,overview,until})=>{
    write('\x1b[2J\x1b[H› 작업 요청\r\n◦ Working (2s • esc to interrupt)\r\n• 초안');
    await until(async()=>(await overview()).status==='busy');
    for(const w of [1280,390]){
      const p=await open(w);
      await show(p,'chat');
      await measure(p,'응답 중');
    }
  });
  await require('./w1-visual-local.cjs')(async({id,open,finish})=>{
    for(const w of [1280,390]){
      const p=await open(w,null,w===390);
      await p.evaluate(id=>select({kind:'structured',id}),id);
      await measure(p,'답변 생성 중');
    }
    await finish();
  });
}
run().catch(e=>{console.error(e);process.exitCode=1});
