'use strict';
const fs=require('node:fs'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const {paths}=require('./project-ownership');

// Recipient pulls one committed specification. No transcript, draft or
// imported reference can act as an automatic forwarding source.
module.exports=async function receive(hub,b){
  const get=id=>hub.projects.getProject(id);
  const dest=get(b.projectId),src=get(b.from);
  const file=paths([b.file])[0];
  if(!dest?.linkedProjects?.includes(src?.id)||src.archivedAt||dest.archivedAt ||
     src.id===dest.id || !/\.(?:graphql|proto|json|ya?ml|xsd|ts)$/i.test(file)||
     /(^|\/)\.|(?:credentials|secret|password|token|private[-_]key)/i.test(file))
    throw Error('연결된 프로젝트와 명세 파일을 확인하세요.');
  const cwd=src.cwd;
  const git=async args=>(await exec('git',args,{cwd,timeout:5000,windowsHide:true,maxBuffer:256*1024})).stdout;
  const commit=(await git(['rev-parse','--verify','HEAD'])).trim();
  if(!/^[0-9a-f]{40,64}$/.test(commit))throw Error('원본 커밋을 확인하세요.');
  const name=commit.slice(0,12)+'-'+path.basename(file).slice(-90);
  if(!b.accept)return {name,commit,revision:dest.revision,sourceRevision:src.revision};
  if(b.accept!==commit || b.revision!==dest.revision || b.sourceRevision!==src.revision)throw Error('대상이나 커밋이 변경되었습니다.');
  const text=await git(['show',commit+':./'+file]);
  if(!text || text.includes('\0') || require('./chbook-client').privateText.test(text))throw Error('공유 가능한 텍스트 명세만 선택하세요.');
  if(get(dest.id)?.revision!==dest.revision || get(src.id)?.revision!==src.revision ||
    b.version && !dest.versions?.some(v=>v.number===b.version))throw Error('프로젝트와 버전을 다시 확인하세요.');
  const dir=hub.projectRefs.ensureDir(dest.id,b.version);
  const target=path.join(dir,name);
  if(!fs.existsSync(target))fs.writeFileSync(target,text,{flag:'wx',mode:0o600});
  else if(!fs.lstatSync(target).isFile()||fs.readFileSync(target,'utf8')!==text)throw Error('같은 이름의 다른 자료가 있습니다.');
  return {files:hub.projectRefs.list(dest.id,b.version),commit};
};
