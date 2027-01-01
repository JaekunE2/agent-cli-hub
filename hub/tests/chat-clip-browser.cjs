const {chromium}=require('playwright');
(async()=>{const {app:f}=await require('./chat-session-fixture')();const b=await chromium.launch({args:['--disable-gpu']}); try{for(const width of [1280,390]){
const errors=[];const p=await b.newPage({serviceWorkers:"block",viewport:{width,height:850},reducedMotion:'no-preference'});p.setDefaultTimeout(3500);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,100))});
const assert=require('node:assert/strict');
let active=0,max=0;
const names=[];
await p.route('**/api/upload?*',async r=>{
  const name=new URL(r.request().url()).searchParams.get('name');
  names.push(name);
  max=Math.max(max,++active);
  await new Promise(resolve=>setTimeout(resolve,100));
  active--;
  await r.fulfill({json:{path:'D:/uploads/'+name}});
});
await p.goto(f.url+'/?open=t:2&tab=chat');
const clip=p.locator('.chat-reply-in button.filebtn:visible').first();
await clip.click();
await p.keyboard.press('Escape');
await p.locator('.more-menu:visible').waitFor({state:'hidden'});
for(const image of [false,true]){
  await clip.click();
  const pick=p.getByRole('menuitem',{name:image?'이미지 업로드':'파일 업로드'});
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),pick.click()]);
  assert.equal(await chooser.element().evaluate(el=>el.accept),image?'image/*':'');
  const files=image?[{name:'사진.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')}]:
    Array.from({length:6},(_,i)=>({name:i+'.txt',mimeType:'text/plain',buffer:Buffer.from('ok')}));
  await chooser.setFiles(files);
  await p.waitForFunction(n=>document.querySelectorAll('[data-att-ready]').length===n,image?7:6);
}
assert.equal(names.length,7);
assert.ok(max<=3);
assert.equal(await p.locator('.att-thumb').count(),1);
await p.evaluate(()=>window.openFolderPickerDialog=(_,cb)=>cb('D:/demo/폴더'));
await clip.focus();
await p.keyboard.press('Enter');
await p.getByRole('menuitem',{name:'Hub 폴더 연결'}).click();
await p.locator('.att-chip.is-dir[data-att-ready]').waitFor();
assert.equal(names.length,7);
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
console.log('PASS',width,'clip file, image and folder, peak uploads',max);
assert.deepEqual(errors,[]);
}}finally{await b.close();await f.close()}})().catch(e=>{console.error(e);process.exitCode=1})
