'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(dir=>{
  require('./wiki-components-fixture.cjs').seed(dir);
  const file=path.join(dir,'session-groups.json');
  const groups=JSON.parse(fs.readFileSync(file));
  groups.groups[0].id='demo';
  fs.writeFileSync(file,JSON.stringify(groups));
},async({open,post})=>{
  const p=await open(390,null,true);
  const q=s=>p.locator(s).first(),tap=s=>q(s).tap(),esc=()=>p.keyboard.press('Escape');
  const edit='[data-note-mode]',save='[data-note-save]',field=q('.group-note-editor');
  async function show(project=false){
    await p.evaluate(async flag=>{
      (await import('/group-wiki.js')).showWiki({id:'demo',name:'QA'},document.body,flag);
    },project);
    await q(edit).waitFor();
  }
  await show();
  await tap(edit);
  await field.fill('group draft');
  await p.evaluate(()=>{
    const call=window.api;
    window.api=(url,opts)=>{
      if(!url.includes('/session-groups/wiki')||opts?.method!=='POST')return call(url,opts);
      window.api=call;
      return Promise.reject(Error('failed write'));
    };
  });
  await tap(save);
  await p.getByText('failed write',{exact:true}).waitFor();
  await esc();
  await show(true);
  a.equal(await p.locator('[data-draft]').count(),0);
  await tap(edit);
  await field.fill('project draft');
  await esc();
  await show();
  await tap('[data-draft]');
  a.equal(await field.inputValue(),'group draft');
  await esc();
  await show(true);
  await tap(edit);
  a.equal(await field.inputValue(),'project draft');
  await tap(save);
  await p.getByText('저장됨',{exact:true}).waitFor();
  await esc();
  await show();
  const url='session-groups/wiki?id=demo';
  const updatedAt=await p.evaluate(async u=>(await api('/api/'+u)).pages[0].updatedAt,url);
  await esc();
  a.equal((await post(url,{action:'save',id:'home',updatedAt,body:'remote'})).status,200);
  await show();
  await tap('[data-draft]');
  await q('[data-title]').waitFor();
  a.equal(await field.inputValue(),'group draft');
  await q('[data-title]').fill('copy');
  await tap(save);
  await q('[data-delete]').waitFor();
  await tap('[data-delete]');
  await tap('.hub-confirm [value=ok]');
  await q('[data-undo-delete]').waitFor();
  await tap('.wiki-layout summary');
  await tap('[data-bin]');
  await tap('[data-purge]');
  await tap('.hub-confirm [value=ok]');
  await q('.wiki-archive').waitFor({state:'detached'});
  a.equal(await p.locator('[data-bin]').count(),0);
  await q('article').getByText('remote').waitFor();
  console.log('PASS distinct group/project drafts, failed write, stale copy and purge');
}).catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/wiki-recovery-boundaries\.cjs:\d+/)?.[0]);process.exitCode=1});
