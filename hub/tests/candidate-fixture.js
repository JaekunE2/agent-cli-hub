'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports = function fixture(root,refine,implement) {
  const cwd=path.join(root,'repo','web');
  fs.mkdirSync(cwd,{recursive:true});
  const git=(...args)=>require('node:child_process').execFileSync('git',args,{cwd,windowsHide:true,encoding:'utf8'}).trim();
  git('init','-q','..');
  git('config','core.autocrlf','false');
  git('config','user.name','fixture');
  git('config','user.email','test@localhost');
  fs.writeFileSync(path.join(cwd,'index.html'),'<head></head><body>original</body>');
  fs.writeFileSync(path.join(cwd,'page.test.cjs'),
    "require('node:test')('button',()=>require('node:assert').match(require('node:fs').readFileSync('index.html','utf8'),/button/));");
  git('add','.');
  git('commit','-qm','baseline');
  const jobs=new Map(),terms=new Map([['1',{id:1,startedAt:10,exited:null,cwd}]]);
  const hub={baseDir:root,terms,projects:{list:()=>[]},termInfo:()=>({status:'idle'}),
    workspaceExecution:{plan:async()=>{}},verificationRuns:require('../verification-runs').createVerificationRuns(path.join(root,'checks.json'))};
  hub.verifyProjectBehavior=require('../project-verification').createProjectVerification(hub.verificationRuns,async()=>{});
  hub.projectCandidates=require('../project-candidates').createProjectCandidates(hub,{
    start(spec) {
      if(refine && spec.stdinText.includes('git diff --no-ext-diff')) {
        refine(spec);
        jobs.set(spec.runId,{state:'finished',result:{outcome:'succeeded'}});
        return;
      }
      if (implement) {
        implement(spec);
        jobs.set(spec.runId,{state:'finished',result:{outcome:'succeeded'}});
        return;
      }
      if (!spec.stdinText.includes('button for mobile')) throw Error('missing prompt');
      fs.writeFileSync(path.join(spec.cwd,'index.html'),
        `<head></head><body><button style="width:100%;height:100%" onclick="this.textContent='ready'">${spec.cli}</button></body>`);
      fs.writeFileSync(path.join(spec.cwd,'design.css'),'/* '+spec.cli+' */');
      jobs.set(spec.runId,{state:'finished',result:{outcome:'succeeded'}});
    },
    recover:id=>jobs.get(id),
  });
  const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  const preview=require('../preview-routes')(hub);
  const route=(url,req,res)=>url.pathname==='/api/projects/candidates'?
    require('../candidate-routes')(hub,url,req,res,send):preview(url.pathname,req,res,send);
  return {hub,git,route,cwd};
};
