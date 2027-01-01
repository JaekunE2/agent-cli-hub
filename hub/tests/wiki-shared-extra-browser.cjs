'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const seed=require('./astra-shared-fixture.cjs'),focus=require('./wiki-shared-extra-focus.cjs');
require('./phase-fixture.cjs')(dir=>{
  const data=seed(dir);
  const write=(id,body)=>fs.writeFileSync(path.join(dir,'data','Hub Wiki',id+'.md'),body);
  write('concepts/소개','# 소개\n\n[[concepts/기준|정확]] [[기준|모호]] [[concepts/기준#없는절|실패]] [[concepts/기준#지침|성공]] [[concepts/기준#중복|중복]]');
  write('concepts/기준','# 주제 기준\n\n## 지침\n\n먼저 확인합니다.\n\n## 중복\n\n## 중복');
  write('entities/기준','# 도구 기준\n\n자료');
  return data;
},async({open,post,data})=>{
  const call=async(action='list',args)=>{
    const result=await post('shared-library',{action,...args});
    a.equal(result.status,200);
    return result.json();
  };
  for(const width of [1280,390]){
    const base=await call(),intro=base.pages.find(p=>p.id==='concepts/소개.md');
    a.deepEqual(intro.ambiguous,['기준','concepts/기준#중복']);
    a.deepEqual(intro.broken,['concepts/기준#없는절']);
    const p=await open(width,page=>seed.isolate(page,data.parent),width===390);
    const q=s=>p.locator(s),esc=()=>p.keyboard.press('Escape');
    await p.emulateMedia({reducedMotion:'reduce'});
    await q('#hubSplash').waitFor({state:'detached'});
    await p.evaluate(()=>openSharedLibrary());
    await q('[data-doc] article').waitFor();
    await q('input[aria-label="위키 검색"]').fill('소개');
    const links=await q('[data-doc] article button').allTextContents();
    await p.getByRole('button',{name:'정확',exact:true}).press('Enter');
    a.equal(await q('[data-doc]>h2').innerText(),'주제 기준');
    let release;
    const gate=new Promise(done=>release=done);
    await p.route('**/wiki-editor.js*',async r=>{await gate;await r.continue()});
    const started=p.waitForRequest('**/wiki-editor.js*');
    const add=p.getByRole('button',{name:'새 문서',exact:true});
    await (width===390?add.tap():add.click());
    await started;
    await esc();
    a.equal(await q('.drw-panel').count(),0);
    release();
    await p.evaluate(()=>import('/wiki-editor.js').then(()=>true));
    const orphan=await q('.drw-panel').count();
    if(orphan)await esc();
    await p.evaluate(()=>openSharedLibrary());
    await add.click();
    await q('.shared-editor').waitFor();
    await esc();
    a.equal(await q('.drw-panel').count(),1);
    await esc();
    const state=await focus(p,data.parent,call,base.binding);
    a.deepEqual({links,orphan,...state},{
      links:['정확','성공'],orphan:0,hasReset:true,manual:['보완',1,['concepts/보완.md']],
      retained:[2,['concepts/배포.md'],['배포']],
      fallback:[1,['concepts/보완.md'],['보완']],empty:[0,[],[]]
    });
    console.log('PASS shared links, delayed editor, search refresh',width);
  }
}).catch(e=>{console.error(e.message.split('?')[0].slice(0,1000));process.exitCode=1});
