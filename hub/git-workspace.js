'use strict';
const fs=require('node:fs');
const path=require('node:path');

function canonical(dir) {
  try { return fs.realpathSync.native(dir); } catch { return path.resolve(dir); }
}

function owner(hub,id,startedAt) {
  const term=hub.terms?.get(String(id));
  if (!term || term.exited!==null || !term.cwd || (term.startedAt || term.meta?.spawnedAt || 0)!==startedAt)
    throw Error('세션이 변경되었습니다. Git 화면을 다시 여세요.');
  return term;
}

async function peers(hub, root, store, current) {
  const base=canonical(root);
  const dirs=new Map(), matches=new Set();
  for (const t of hub.terms?.values() || []) {
    if (t===current || t.exited!==null || !t.cwd || t.meta?.remoteRun) continue;
    for (const folder of new Set([t.cwd,t.gitTarget].filter(Boolean))) {
      const dir=canonical(folder), rel=path.relative(base,dir);
      if (path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep)) continue;
      if (!dirs.has(dir)) dirs.set(dir,new Set());
      dirs.get(dir).add(t);
    }
  }
  await Promise.all([...dirs].map(async ([dir,terms])=>{
    // Nested directories share the root unless there is a repository boundary.
    let nested=false;
    for (let p=dir; path.relative(base,p) && path.dirname(p)!==p; p=path.dirname(p)) {
      if (fs.existsSync(path.join(p,'.git'))) { nested=true; break; }
    }
    if (nested) {
      const found=await store.resolveRepoRoot(dir).catch(()=>null);
      if (found && path.relative(base,canonical(found))) return 0;
    }
    for (const t of terms) matches.add(t);
  }));
  return matches.size;
}

async function validateWrite(hub,store,cwd,b) {
  const t=owner(hub,b.ownerTerm,b.ownerStarted);
  const check=()=>{
    if (owner(hub,b.ownerTerm,b.ownerStarted)!==t || !cwd ||
        (t.gitTargetRevision || 0)!==(b.targetRevision || 0) ||
        path.relative(canonical(t.gitTarget || t.cwd),canonical(cwd)))
      throw Error('Git 작업 대상이 다릅니다. 현재 폴더를 Git 대상으로 선택하세요.');
  };
  check();
  const root=await store.resolveRepoRoot(cwd);
  if (b.expectedRoot && path.relative(canonical(root),canonical(b.expectedRoot)))
    throw Error('저장소가 변경되었습니다. Git 화면을 다시 여세요.');
  if (await peers(hub,root,store,t) && !b.sharedConfirmed)
    throw Error('같은 폴더에 다른 세션이 있습니다. 새로고침 후 공유 범위를 확인하세요.');
  check();
  return root;
}
module.exports={canonical,peers,owner,validateWrite};
