'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  await p.setContent('<main><button id="anchor">설정</button><div id="composer"></div><section id="local"></section></main>');
  await p.addScriptTag({path:'hub/public/structured-chat-ui.js'});
  for(const [width,native]of [[360,true],[1280,false]]){
    await p.setViewportSize({width,height:720});
    const result=await p.evaluate(async isNative=>{
      const settings={autoApproveCommands:true,autoApproveDeletes:true,limitRounds:false};
      const servers=[{id:'fixture',label:'fixture',url:'http://127.0.0.1:1',models:['small']}];
      const toolPolicy=isNative?{readOnly:true,fullFolderAccess:false,maxWorkspaceDirs:8}:undefined;
      let applied;
      window.api=async(url,options={})=>{
        if(url.includes('model='))return {efforts:['auto']};
        if(options.body?.action==='round-limit')settings.limitRounds=options.body.enabled;
        return {settings,servers,toolPolicy};
      };
      const host=document.getElementById('local');
      await mountLocalServerSettings(host);
      host.querySelector('[data-local-setting="limitRounds"]').click();
      const chat={agent:'local',canReviewEdits:isNative,canReviewCommands:isNative,serverId:'fixture',account:'small',fullFolderAccess:true,workspaceDirs:['initial']};
      await openRunSettings(chat,document.getElementById('anchor'),document.getElementById('composer'),()=>'',v=>{applied=v});
      await Promise.resolve();
      const form=document.querySelector('.run-settings-inline');
      const hidden=form.elements.fullFolderAccess.parentElement.hidden;
      const enabled=!form.elements.workspaceDirs.disabled;
      const review=form.elements.allowFileChanges;
      const offered=!review.parentElement.hidden&&!review.disabled&&!review.checked;
      if(offered)review.click();
      const command=form.elements.allowHostCommands;
      if(isNative&&(!command.parentElement.hidden&&!command.disabled&&!command.checked))command.click();
      const summary=host.querySelector('[data-local-approval]').textContent;
      const count=host.querySelectorAll('[data-local-setting]').length;
      form.querySelector('[type="submit"]').click();
      await Promise.resolve();
      return {applied,hidden,enabled,summary,count,offered,limited:settings.limitRounds};
    },native);
    if(native){
      const replay=await p.evaluate(async()=>{
        const r={action:'restore',id:'version',hash:'expected',path:'note.md'};
        const host=document.getElementById('local');
        const created={path:'create.md',id:'stamp',action:'undo-create',hash:'h'};
        host.innerHTML=reviewedFiles({role:'assistant',tools:[{recovery:[r,created]}]},1);
        const button=host.querySelector('[data-reviewed-file="1:0:0"]');
        const create=host.querySelector('[data-reviewed-file="1:0:1"]');
        const sent=[];
        window.confirmHubAction=async()=>false;
        window.api=async(url,{body})=>sent.push([url,body]);
        await recoverReviewedFile(button,'test',r);
        window.confirmHubAction=async()=>true;
        await recoverReviewedFile(button,'test',r);
        await recoverReviewedFile(create,'test',created);
        return [sent,button.textContent,create.textContent];
      });
      a.deepEqual(replay,[[['/api/code/operation',{action:'restore',id:'version',cwd:'test',path:'note.md',expectedHash:'expected'}],
        ['/api/code/operation',{action:'undo-create',id:'stamp',cwd:'test',path:'create.md',expectedHash:'h'}]],'복구 완료','복구 완료']);
    }
    a.equal(result.hidden,native);
    a.equal(result.enabled,native);
    a.equal(result.offered,native);
    a.equal(result.applied.allowFileChanges,native||undefined);
    a.equal(result.applied.allowHostCommands,native||undefined);
    a.equal(result.limited,true);
    a.equal(result.count,native?1:3);
    a.match(result.summary,native?/읽기 전용/:/자동 허용/);
    a.equal(result.applied.fullFolderAccess,!native);
    if(native)a.deepEqual(result.applied.workspaceDirs,['initial']);
  }
};
