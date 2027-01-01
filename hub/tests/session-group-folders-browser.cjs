'use strict';
const a=require('node:assert/strict');
const {seed,guard,conflict,picker}=require('./session-group-folders-fixture.cjs');
require('./phase-fixture.cjs')(seed,async({open,data})=>{
  const {source,defaultDir,shared,other}=data;
  for(const width of [1280,390]){
    const touch=width===390,id=touch?'touch':'desk',[one,two]=data[id];
    const p=await open(width,guard,touch),writes=[];
    a.ok(await p.evaluate(()=>state.features.sessionGroupFolders));
    p.on('request',r=>{
      const path=new URL(r.url()).pathname;
      if(r.method()==='PUT'&&path.endsWith('/folders')){
        const {primaryCwd,applyToSessions}=r.postDataJSON();
        writes.push([path,primaryCwd,applyToSessions]);
      }
    });
    const ui=require('./session-group-folders-ui.cjs')(p,id,touch);
    const {main,apply,toggle,show,close,save,fresh,use,q}=ui;
    const badge=(sid,cwd)=>p.waitForFunction(([sid,cwd])=>{
      const b=document.querySelector('#bar [data-workspace-folder]');
      return b?.dataset.workspaceFolder==='session:codex:'+sid&&b.dataset.folderPrimary===cwd;
    },[sid,cwd]);
    const view=async(sid,cwd)=>{
      await p.evaluate(id=>select({kind:'recent',id},'chat',true),sid);
      await badge(sid,cwd);
    };
    await p.waitForFunction(sid=>state.recent?.some(r=>r.sessionId===sid),one);
    await view(one,source);
    const draft=p.locator('[data-chat-prompt]').first();
    await draft.fill('Draft '+width);
    await show();
    await main.fill(defaultDir);
    await picker(p,ui,shared);
    await close();
    a.deepEqual(writes,[]);

    await show();
    a.equal(await main.inputValue(),'');
    await main.fill(defaultDir);
    await toggle(true);
    await toggle(false);
    await save();
    await badge(one,source);
    await fresh(id,defaultDir);
    await fresh('other',source);

    await show();
    a.equal(await main.inputValue(),defaultDir);
    await conflict(p,ui,shared,defaultDir);
    await picker(p,ui,shared,true);
    await toggle(true);
    await save();
    await badge(one,shared);
    await fresh(id,shared);
    await show();
    a.equal(await main.inputValue(),shared);
    await use(q('clear'));
    a.equal(await main.inputValue(),'');
    a.ok(!await apply.isChecked());
    await save(true);
    await show();
    a.equal(await main.inputValue(),'');
    await close();
    a.equal(await draft.inputValue(),'Draft '+width);
    await badge(one,shared);
    await view(two,shared);
    await view(other,source);
    const path='/api/session-groups/'+id+'/folders';
    a.deepEqual(writes,[[path,defaultDir,false],[path,shared,true],[path,null,false]]);
    await p.close();
    console.log('PASS group folders: cancel, save, retry, apply, clear, draft, isolation',width);
  }
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
