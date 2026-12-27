'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {fork}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {candidateBaseline}=require('./project-candidate-git');

async function managed(root) {
  const {root:repo}=await candidateBaseline(root);
  const parent=path.dirname(repo);
  if (path.basename(parent)!=='.hub-worktrees' || !/^task-[\w-]+$/.test(path.basename(repo)) ||
      !(await fs.lstat(path.join(repo,'.git'))).isFile()) throw Error('먼저 독립 브랜치에서 작업을 여세요.');
}

async function nodeSite(root,entry) {
  await managed(root);
  if(typeof entry!=='string'||entry.length>260||!/^(?:[\w-]+\/)*[\w-]+\.[cm]?js$/.test(entry)) throw Error('Node 요청 처리 파일을 확인하세요.');
  const file=path.join(root,entry);
  if(path.relative(file,await fs.realpath(file))) throw Error('연결된 파일은 실행할 수 없습니다.');
  const config=await require('./preview-plan').settings(root);
  const secret=randomUUID();
  const data=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'hub-preview-'));
  const env={...config.env,NODE_ENV:'test',HOST:'127.0.0.1',PORT:'0',HUB_DATA_DIR:data,
    DATABASE_URL:'file:'+path.join(data,'preview.sqlite'),TEMP:data,TMP:data};
  if(process.env.SystemRoot) env.SystemRoot=process.env.SystemRoot;
  const child=fork(require.resolve('./preview-node-worker'),[],{cwd:root,env,execArgv:[],silent:true,windowsHide:true});
  child.once('exit',()=>fs.rm(data,{recursive:true,force:true}).catch(()=>{}));
  child.stdout.resume();
  child.stderr.resume();
  const close=()=>{if(child.connected) child.disconnect();};
  try {
    const port=await new Promise((resolve,reject)=>{
      const fail=reason=>{
        clearTimeout(timer);
        reject(Error(reason==='module'?'Node 모듈을 불러오지 못했습니다. 의존성과 import 경로를 확인하세요.':
          reason==='syntax'?'Node 앱의 시작 파일이나 가져온 모듈에 구문 오류가 있습니다.':
          reason==='timeout'?'Node 앱 시작 시간이 초과되었습니다.':
          'Node 서버 시작 실패 · HTTP 요청 처리 함수를 내보내는 파일을 선택하세요.'));
      };
      const timer=setTimeout(()=>fail('timeout'),8500);
      child.once('error',fail).once('exit',fail).once('message',msg=>{
        if(!Number.isInteger(msg?.port) || msg.port<1024 || msg.port>65535) return fail(msg?.reason);
        clearTimeout(timer);
        resolve(msg.port);
      });
      child.send({entry:file,secret},err=>{if(err) fail();});
    });
    const origin='http://127.0.0.1:'+port;
    return {root,entry,file,secret,origin,url:origin+'/',dynamic:true,close};
  } catch(e){close();throw e;}
}
// Keep the same object for browser routing and error observers. Publish the new
// loopback address only after a fresh worktree worker is ready.
async function restartSite(site) {
  const next=await nodeSite(site.root,site.entry);
  const close=site.close;
  Object.assign(site,next);
  close();
}
module.exports={managed,nodeSite,restartSite};
