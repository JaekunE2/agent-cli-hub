'use strict';
const a=require('node:assert/strict');
const {seed}=require('./wiki-components-fixture.cjs');
process.env.ACH_LANG='ko';
let step='';
require('./phase-fixture.cjs')(seed,async({open,post})=>{
  for(const width of [1280,390]){
    const mobile=width===390;
    const url=mobile?'session-groups/wiki?id=team':'project-wiki?id=demo';
    const res=await post(url,{action:'save',parent:'home',title:'예시',body:'연결 확인'});
    a.equal(res.status,200);
    const p=await open(width,null,mobile);
    try{
      await p.evaluate(async group=>{
        const id=group?'team':'demo';
        (await import('/group-wiki.js')).showWiki({id,name:'문서'},document.body,!group);
      },mobile);
      const host=p.locator('.drw-panel:has(.wiki-layout)');
      const el=s=>host.locator(s),field=el('.wk-editor textarea'),menu=el('.wk-menu[open]');
      const act=b=>mobile?b.tap():b.click();
      await act(el('[data-note-mode]'));
      await field.waitFor();
      const all=await p.evaluate(async()=>(await import('/wiki-commands.js')).commands);
      const names=new Set(all.map(c=>c[0]));
      a.equal(names.size,34);
      const pick=name=>act(menu.getByRole('button',{name,exact:true}));
      async function choose(label,sub){
        step=width+' '+label+' '+(sub||'');
        await act(el('[data-insert]'));
        await pick('모든 블록 보기');
        if(['CLI 세션','프로젝트','작업 결과물'].includes(label)){
          await p.evaluate(()=>{
            state.terms=[{id:'41',title:'샘플 CLI'}];
            state.projects=[{id:'demo',name:'프로젝트 A'}];
          });
        }
        await pick(label);
        if(sub)await pick(sub);
        await menu.waitFor({state:'hidden'});
        names.delete(label);
      }
      const c={p,width,field,act,choose,el,menu,all};
      await require('./wiki-insert-text.cjs')(c);
      const media=await require('./wiki-insert-media.cjs')(c);
      step=width+' saved blocks';
      await require('./wiki-insert-check.cjs')(c,media);
      a.deepEqual([...names],[]);
      step=width+' rich';
      await require('./wiki-insert-rich.cjs')(c,media,p);
      console.log('PASS',width,'34 commands, templates, media and persistence');
    }finally{await p.close()}
  }
}).catch(e=>{
  console.error('failed',step,e.name,e.message.split('\n')[0].split('?')[0].slice(0,90),
    e.stack?.match(/wiki-insert-[\w-]+\.cjs:\d+/g)?.slice(0,4));
  process.exitCode=1;
});
