'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const files=new Map();
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
   if(url.pathname!=='/api/wiki-media'||req.method!=='GET')return false;
   const data=files.get(url.searchParams.get('id'));
   res.setHeader('Content-Type',data.contentType);res.end(data.body);return true;
 });
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
 for(const width of [1280,390]){
  const p=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'});
  p.setDefaultTimeout(4500);
  const errors=[],seen=new Set(),blocks=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  let home={id:'home',title:'Test',body:'',updatedAt:1};
  const other={id:'other',title:'Other',body:'linked',parent:'home',updatedAt:1};
  await p.route('**/mermaid.js',r=>r.fulfill({path:require.resolve('../node_modules/mermaid/dist/mermaid.min.js')}));
  await p.route('**/api/session-groups/wiki?*',r=>{
    if(r.request().method()==='POST')home={...home,...r.request().postDataJSON()};
    return r.fulfill({json:{pages:[home,other],selected:'home'}});
  });
  files.clear();
  await p.route('**/api/wiki-media*',r=>{
    const req=r.request();
    if(req.method()==='POST'){
      const id=String(files.size+1).repeat(64),type=req.headers()['content-type'];
      files.set(id,{contentType:type,body:req.postDataBuffer()});
      return r.fulfill({json:{id,type}});
    }
    return r.continue();
  });
  await p.goto(app.url);await p.waitForFunction(()=>booted);
  await p.evaluate(async()=>{
    state.projects=[{id:'pr',name:'Project'}];state.terms=[{id:'41',title:'CLI'}];
    (await import('/group-wiki.js')).showWiki({id:'a',name:'Test'},document.body);
  });
  await p.click('[data-note-mode]');
  const f=p.locator('.wk-editor textarea');
  const choose=async(label,sub)=>{
    seen.add(label);
    await p.evaluate(([label,sub])=>{
      state.projects=[{id:'pr',name:'Project'}];state.terms=[{id:'41',title:'CLI'}];
      const click=l=>{
        const b=[...document.querySelectorAll('.wk-menu[open] .wk-items button')].find(b=>b.ariaLabel===l);
        if(!b)throw Error(l);b.click();
      };
      document.querySelector('[data-insert]').click();
      click('모든 블록 보기');click(label);if(sub)click(sub);
    },[label,sub]);
  };
  for(const [label,match] of [['회의록','참석자'],['의사결정','선택지'],['문제 해결','증상']]){
    await f.fill('');await choose('빈 문서 서식',label);assert.ok((await f.inputValue()).includes(match));
  }
  for(const [cmd,want] of Object.entries({formatBlock:'## abc',bold:'**abc**',italic:'*abc*',insertUnorderedList:'- abc',insertOrderedList:'1. abc'})){
    await f.fill('abc');await f.selectText();await p.click('[data-cmd='+cmd+']');
    assert.equal(await f.inputValue(),want);
    for(const [key,text] of [['undo','abc'],['redo',want]]){
      await f.selectText();await p.click('[data-cmd='+key+']');assert.equal(await f.inputValue(),text);
    }
  }
  await f.fill('A\n\nB');await f.press('Control+End');
  for(const [label,text] of [['위로 이동','B\n\nA'],['아래로 이동','A\n\nB'],['복제','A\n\nB\n\nB']]){
    await choose(label);assert.equal(await f.inputValue(),text);
  }
  const commands=await p.evaluate(async()=>(await import('/wiki-commands.js')).commands);
  for(const [label,id,kind] of commands){
    if(['move','action','file'].includes(kind))continue;
    await f.fill('');await choose(label,({term:'CLI',artifacts:'CLI',projects:'Project','[[{문서 제목}]]':'Other'})[id]);
    const text=await f.inputValue();assert.ok(text,label);blocks.push(text.replace('두 번째 탭 | 내용','두 번째 탭 | second'));
  }
  const video=Buffer.from(await p.evaluate(async()=>{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const stream=canvas.captureStream(10),rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
    const bytes=new Promise(resolve=>rec.ondataavailable=async e=>resolve([...new Uint8Array(await e.data.arrayBuffer())]));
    rec.start();
    for(let i=1;i<=4;i++){ctx.fillRect(0,0,i*15,30);await new Promise(r=>setTimeout(r,120))}
    rec.stop();stream.getTracks().forEach(t=>t.stop());return bytes;
  }));
  for(const [label,name,mime] of [['이미지','a.png','image/png'],['동영상','b.webm','video/webm'],['PDF','c.pdf','application/pdf'],['파일 첨부','d.txt','text/plain']]){
    await f.fill('');
    const event=p.waitForEvent('filechooser');await choose(label);
    const buffer=name==='b.webm'?video:name==='a.png'?Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64'):Buffer.from(name);
    await (await event).setFiles({name,mimeType:mime,buffer});
    await p.waitForFunction(name=>document.querySelector('.wk-editor textarea').value.includes(name),name);
    assert.deepEqual([...files.values()].at(-1).body,buffer);blocks.push(await f.inputValue());
  }
  const body=blocks.join('\n\n')+'\n\n::수식 x_i^2\n::안내 hello';
  await f.fill(body);await p.click('[data-note-save]');
  const a=p.locator('article.group-note-preview');
  await a.locator('table').waitFor();assert.equal(home.body,body);
  for(const selector of ['h2','h3','h4','ul li','ol li','blockquote','hr','table td','.wk-check','details','[data-kind=카드] strong','[data-kind=단] div','pre','math msub','math msup','figure img','figure video[controls]','.wiki-link[data-page=other]']){
    assert.ok(await a.locator(selector).count(),selector);
  }
  assert.equal(await a.locator('[data-kind=안내]').count(),2);
  assert.match(await a.innerText(),/본문/);
  assert.ok((await a.locator('pre').allTextContents()).some(t=>t.includes('"key"')));
  assert.deepEqual(await a.locator('meter').evaluateAll(ms=>ms.map(m=>m.value)),[30,70]);
  await a.locator('summary').click();assert.ok(await a.locator('details[open] div').isVisible());
  await a.locator('[data-kind=탭] button').last().click();assert.equal(await a.locator('[data-kind=탭] p').innerText(),'second');
  await a.locator('h3').first().evaluate(h=>h.scrollIntoView=()=>window.jumped=true);
  await a.locator('[data-kind=목차] button').nth(1).click();assert.ok(await p.evaluate(()=>window.jumped));
  await a.locator('.mermaid-host svg').waitFor();
  assert.ok(await a.locator('video').evaluate(async v=>{v.muted=true;await v.play();return v.videoWidth>0}));
  for(const name of ['c.pdf','d.txt']){
    const event=p.waitForEvent('download');await a.locator('a[download="'+name+'"]').click();
    const file=await event;assert.equal(file.suggestedFilename(),name);
    assert.equal(require('fs').readFileSync(await file.path(),'utf8'),name);
  }
  assert.equal(await a.locator('[data-kind=연결] button').count(),4);
  const routes=await a.evaluate(async article=>{
    const old=select,close=article.beforeWikiNavigate,links=[];
    try{
      select=(dest,tab)=>links.push([dest.kind,dest.id||'',tab||dest.tab||'']);
      article.beforeWikiNavigate=()=>true;
      for(const btn of article.querySelectorAll('[data-kind=연결] button'))btn.click();
      await Promise.resolve();return links;
    }finally{select=old;article.beforeWikiNavigate=close}
  });
  assert.deepEqual(routes,[['term','41',''],['projects','pr',''],['term','41','files'],['vault','','skills']]);
  await a.locator('.wiki-link').click();await a.getByText('linked').waitFor();
  await p.click('[data-note-mode]');await choose('하위 문서');
  assert.equal(await p.locator('.wiki-layout label select').first().inputValue(),'other');
  assert.equal(await f.inputValue(),'');assert.equal(seen.size,35);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.click('[data-more]');await p.selectOption('[data-format]','html');
  const rich=p.locator('.wiki-rich');await rich.focus();await choose('체크리스트');
  await rich.press('End');await choose('복제');
  const checks=rich.locator('.wk-check');await checks.last().click();
  assert.equal(await checks.count(),2);assert.match(await f.inputValue(),/\[ \].*\[x\]/);
  await rich.evaluate(el=>{el.replaceChildren();el.dispatchEvent(new Event('input'));el.focus();getSelection().collapse(el,0)});
  await choose('Mermaid 다이어그램');await p.click('.wk-editor [data-preview]');
  await p.locator('.wiki-preview .mermaid-host svg').waitFor();
  await p.goto(app.url);await p.waitForFunction(()=>booted);
  await p.evaluate(()=>{const task={id:'concepts/Test.md',title:'Test',text:'<!-- hub-wiki:start -->\n- [ ] 하나\n- [x] 둘\n<!-- hub-wiki:end -->',revision:'v1',out:[],back:[],mtime:10,meta:{}};window.saved=[];openMemoryWiki(async()=>({pages:[{...task}],indexed:true,local:false,available:true}),null,{call:async(action,d)=>{if(action==='save'){saved.push(d);task.text=d.text;task.revision='v2'}return {}}});});
const testBox=p.locator('.shared-reading .wk-check');await testBox.first().waitFor();await testBox.first().click();await p.waitForFunction(()=>saved.length===1);
  assert.equal(await p.evaluate(()=>saved[0].text),'<!-- hub-wiki:start -->\n- [x] 하나\n- [x] 둘\n<!-- hub-wiki:end -->');
  assert.deepEqual(errors,[]);console.log(width,seen.size,'passed');
 }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
