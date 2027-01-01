'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=async({p,root,run,id,a,use,file,board,show,open,work})=>{
  const row=p.locator('[data-file-run="'+run+'"]');
  const source=phase=>row.locator('[data-file-run-phase='+phase+']');
  const drawer=p.locator('[data-drw-file-run]');
  for(const phase of ['start','finish']){
    const start=phase==='start',number=start?'1.0.0':'1.0.1';
    await show();await open();
    a.equal(await drawer.count(),2);
    await use(drawer.and(p.locator('[data-phase='+phase+']')));
    const list=source(phase).locator('[data-file-run-view]');
    await list.waitFor();
    a.ok(await list.evaluate(el=>document.activeElement===el));
    await use(list);
    const modal=p.getByRole('dialog',{name:start?'시작 스냅샷 파일':'완료 스냅샷 파일'});
    await modal.getByText(file,{exact:true}).waitFor();
    const expected=[start?'old.txt':'new.txt','same.txt',file];
    a.deepEqual((await modal.locator('code').allTextContents()).sort(),expected);
    await p.keyboard.press('Escape');
    await modal.waitFor({state:'hidden'});
    await use(source(phase).locator('[data-file-run-restore]'));
    const form=p.locator('dialog.pj-dialog[open]');
    await form.locator('[name=version]').fill(number);
    await form.locator('[name=goal]').fill('Restore '+phase);
    await use(form.getByRole('button',{name:'버전 생성',exact:true}));
    await p.locator('#projectVersionTask').waitFor();
    const project=await board();
    const {workspace,goal}=project.versions.find(v=>v.number===number);
    a.ok(workspace.startsWith(path.join(root,'workspaces',id,number)+path.sep));
    a.equal(goal,'Restore '+phase);
    a.deepEqual(fs.readdirSync(workspace).sort(),expected);
    a.equal(fs.readFileSync(path.join(workspace,file),'utf8'),start?'initial content!\n':'changed by reply\n');
    a.equal(fs.readFileSync(path.join(work,file),'utf8'),'unsaved later work');
    a.equal(project.tasks.length,1);
    a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
};
