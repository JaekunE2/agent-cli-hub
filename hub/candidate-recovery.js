'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {readJsonSafe}=require('./vault-formats');
const {candidateBaseline}=require('./project-candidate-git');

async function recoverRuns(hub,follow) {
  const folder=path.join(hub.baseDir,'data','project-candidates');
  const names=await fs.readdir(folder).catch(err=>{if(err.code==='ENOENT') return [];throw err;});
  for (const name of names) {
    if(!name.endsWith('.json')) continue;
    const run=readJsonSafe(path.join(folder,name),null);
    if (!run?.startedAt || run.state!=='running' || run.ownerPort!==hub.port) continue;
    try {
      const stored=run.chatScope
        ? await require('./candidate-chat').chatScope(hub,run.chatScope)
        : {project:hub.projects.list().find(p=>p.id===run.project)};
      const task=stored.task || stored.project?.tasks.find(t=>t.id===run.task);
      if (!task || stored.project.id!==run.project || task.id!==run.task || run.version!==(task.version||'')) continue;
      const cwd=task.worktreePath || require('./version-files').versionWorkspace(stored.project,task.version);
      if(cwd!==run.cwd || (await candidateBaseline(cwd)).root!==run.base.root) continue;
      const relative=path.relative(run.base.root,cwd);
      if(path.isAbsolute(relative)||relative.split(path.sep).includes('..')) continue;
      for(const [i,row] of run.candidates.entries()) {
        if (!['running','checking'].includes(row.state)) continue;
        const expected=path.join(run.base.root,'.hub-worktrees',row.refinement?'refine-'+row.id:'compare-'+run.id+'-'+(i+1),relative);
        if (row.dir!==expected || path.relative(expected,await fs.realpath(expected))) throw Error();
      }
      follow(run,name);
    } catch { /* A moved or unavailable workspace stays interrupted. */ }
  }
}

function restoreCheck(hub,run,row) {
  const last=hub.verificationRuns.forTask(run.project,run.task,row.id)[0];
  if (!last || last.version!==run.digest || last.commit!==row.commit || last.workspace!==row.dir ||
      !['pass','fail'].includes(last.status)) throw Error('중단된 검증의 결과를 확인할 수 없습니다.');
  row.check=last.status;
  row.evidenceId=last.id;
  row.testSummary=last.evidence?.summary?.slice(0,800);
  row.state='done';
}

module.exports={recoverRuns,restoreCheck};
