'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const terms=['1','2'].map(id=>({id,agent:'codex',title:'test '+id,status:'idle',exited:null,startedAt:Date.now()}));
  const groups={groups:[{id:'a',name:'Team'},{id:'b',name:'Other'}],assignments:{'term:1':'a','term:2':'b'}};
  let sends=0;
  const {pagesOf,editPage}=require('../session-wiki');
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return true};
    if(u.pathname==='/api/overview')return json({terms,consoles:[],live:[],sessionGroups:{...groups,groups:groups.groups.map(({id,name})=>({id,name}))}});
    if(u.pathname==='/api/term/send')sends++;
    if(u.pathname!=='/api/session-groups/wiki')return;
    const group=groups.groups.find(g=>g.id===u.searchParams.get('id'));
    let selected='home';
    if(req.method==='POST'){
      let s='';for await(const c of req)s+=c;
      const result=editPage(group,JSON.parse(s));
      assert.equal(result[0],200);
      selected=result[1];
    }
    return json({ok:true,pages:pagesOf(group),selected});
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [1200,360]){
      const p=await b.newPage({viewport:{width,height:760},hasTouch:width<500});
      p.setDefaultTimeout(6000);
      p.on('pageerror',e=>console.error(e.message));
      await p.goto(app.url+'/?open=t:1&tab=chat');
      const q=s=>p.locator(s).first();
      const input=q('[data-chat-prompt]');
      await input.fill('기존 요청');
      if(width===1200){
        await q('[data-sgrp-drag=a]').click({button:'right'});
        await p.getByRole('menuitem',{name:'그룹 위키'}).click();
        await q('[data-note-mode]').click();
        await q('.group-note-editor').fill('# Goals\n- [[Plan]]');
        await q('[data-note-save]').click();
      }else{
        await p.tap('#btnMenu');
        await q('[data-sgrp-note=a]').tap();
      }
      await q('.group-note-preview').waitFor();
      assert.match(await q('.group-note-preview').innerText(),/Goals/);
      await q('.wiki-link').click();
      if(width===1200){
        assert.equal(await q('[data-title]').inputValue(),'Plan');
        await q('.group-note-editor').fill('roadmap');
        await q('[data-note-save]').click();
      }
      await p.getByRole('heading',{name:'Plan',exact:true}).waitFor();
      if(width<500)await q('.wiki-layout summary').click();
      await q('.wiki-layout input[type=search]').fill('roadmap');
      assert.equal(await p.locator('.wiki-layout nav button').count(),1);
      await q('.wiki-layout nav button').click();
      await q('[data-note-use]').click();
      assert.match(await input.inputValue(),/기존 요청[\s\S]*Team[\s\S]*roadmap/);
      assert.doesNotMatch(await input.inputValue(),/Goals/);
      await q('[data-chat-tools]').click();
      await p.getByRole('menuitem',{name:'그룹 위키'}).click();
      await q('.group-note-preview').waitFor();
      await p.keyboard.press('Escape');
      await q('.group-note-preview').waitFor({state:'detached'});
      if(width<500) await p.tap('#btnMenu');
      await q('[data-sgrp-note=b]').click();
      await q('.group-note-preview').waitFor();
      assert.equal(await q('[data-note-use]').isVisible(),false);
      assert.equal(sends,0);
      console.log('PASS',width);
    }
  }finally{await b.close();await app.close()}
})()
