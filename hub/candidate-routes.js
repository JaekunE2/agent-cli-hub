'use strict';
const {localAccess}=require('./schedule-api-input');
const {readVerificationBody}=require('./verification-runs');
const {chatScope,testsIn}=require('./candidate-chat');
const {versionWorkspace}=require('./version-files');

module.exports=async function candidates(hub,url,req,res,send) {
  const q=url.searchParams, api=hub.projectCandidates;
  const local=localAccess(req);
  const chat=q.has('term') || q.has('sid');
  if((chat || req.method==='POST') && !local) {
    send(res,403,{error:'Hub PC에서 비교를 시작하세요.'});
    return true;
  }
  try {
    const input=req.method==='POST'?await readVerificationBody(req,128000):null;
    let project,task;
    if (chat) {
      const scope=q.has('sid') ? {sid:q.get('sid')} : {term:q.get('term'),startedAt:q.get('startedAt')};
      ({project,task}=await chatScope(hub,scope,input?.action));
      project.chatScope=scope;
      if (input?.action==='start') {
        const prompt=typeof input.prompt==='string'?input.prompt.trim():'';
        if (!prompt || prompt.length>5000) throw Error('비교할 작업을 1~5000자로 입력하세요.');
        task.title=prompt.split(/\r?\n/)[0].slice(0,100);
        task.detail=prompt.slice(task.title.length).trim();
      }
    } else {
      project=hub.projects.list().find(p=>p.id===q.get('project'));
      task=project?.tasks.find(t=>t.id===q.get('task'));
    }
    if (!task || !api) {send(res,404,{error:'비교할 작업을 찾을 수 없습니다.'});return true;}
    if (!input && q.get('candidate')) {
      send(res,200,await api.diff(project,task,q.get('candidate')));
      return true;
    }
    if (input) {
      if (input.action==='start') await api.start(project,task,input);
      else if (input.action==='refine') await api.refine(project,task,input);
      else if (input.action==='combine') await api.combine(project,task,input);
      else if (input.action==='apply') await api.apply(project,task,input);
      else throw Error('후보 비교 요청을 확인하세요.');
    }
    const data=api.view(project,task);
    if (!local && data.run) {
      delete data.run.screen;
      for(const row of data.run.candidates)delete row.accountId;
    }
    if (local && q.has('tests')) {
      data.previewSetup=require('./preview-browser').previewSetup();
      const {accounts}=require('./candidate-targets');
      data.accounts=Object.fromEntries([...new Set(data.options.map(o=>o.cli))].map(cli=>[cli,accounts(hub,cli)]));
      const cwd=task.worktreePath || versionWorkspace(project,task.version);
      if (cwd) data.tests=await testsIn(cwd).catch(()=>[]);
    }
    send(res,200,data);
  } catch(e) {
    send(res,e.status||409,{error:e.cmd?'Git 작업 폴더를 확인하세요.':e.message});
  }
  return true;
};
