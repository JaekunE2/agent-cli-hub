'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {candidateWorktree,commitCandidate,restoreFiles}=require('./project-candidate-git');

module.exports=async function combine(run,input,verify) {
  const original=id=>run.candidates.find(c=>c.id===id && !c.combined && c.state==='done' && c.check==='pass');
  const base=original(input.base), other=original(input.other);
  const files=Array.isArray(input.files)?[...new Set(input.files)]:[];
  if (!base || !other || base===other || !files.length || files.some(f=>!other.files.includes(f))) {
    throw Error('테스트를 통과한 서로 다른 두 후보와 변경 파일을 선택하세요.');
  }
  const parent=path.join(run.base.root,'.hub-worktrees');
  if(path.relative(parent,await fs.realpath(parent))) throw Error('후보 폴더를 확인하세요.');
  const id=randomUUID();
  const tree=await candidateWorktree(run.base.root,path.join(parent,'combine-'+id),base.commit);
  await restoreFiles(tree,other.commit,files);
  const candidate={id,dir:path.join(tree,path.relative(run.base.root,run.cwd)),state:'checking',
    combined:{base:base.id,other:other.id,files},label:base.label+' + '+other.label+' · '+files.length+'개 파일'};
  if(path.relative(candidate.dir,await fs.realpath(candidate.dir))) throw Error('연결된 작업 폴더는 지원하지 않습니다.');
  Object.assign(candidate,await commitCandidate(tree,run.base.commit));
  if(candidate.commit===base.commit || !candidate.fileCount) throw Error('조합 후 변경된 내용이 없습니다.');
  await verify(run,candidate);
  candidate.state='done';
  run.candidates.push(candidate);
};
