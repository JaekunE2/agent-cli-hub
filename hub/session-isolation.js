'use strict';

// On Windows even spawning git can stall the HTTP loop. Use a short-lived
// worker for checkout and bulk inspection. Keep rollback on the live terms map.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const worktree = require('./session-worktree');

if (!isMainThread && workerData?.sessionIsolation) {
  const task = workerData.inspect
    ? require('./git-checkpoints').createGitCheckpoints().inspectWorktrees(workerData.cwd,workerData.inspect)
    : worktree.create(workerData.cwd, workerData.copyTracked);
  task.then(
    work => parentPort.postMessage({work}),
    err => parentPort.postMessage({error:err.message})
  );
}

function run(cwd, options) {
  return new Promise((resolve,reject) => {
    const worker = new Worker(__filename, {
      workerData: { sessionIsolation:true, cwd, ...options },
      execArgv: []
    });
    worker.once('message', ({work,error}) => work ? resolve(work) : reject(Error(error)));
    worker.once('error', reject);
    worker.once('exit', () => reject(Error('Git 작업 결과를 받지 못했습니다. 작업 폴더를 확인하세요.')));
  });
}

module.exports = {
  create:(cwd,copyTracked=false)=>run(cwd,{copyTracked}),
  inspect:(cwd,inspect)=>run(cwd,{inspect}),
  rollback:worktree.rollback
};
