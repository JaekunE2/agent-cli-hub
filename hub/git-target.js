'use strict';
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {owner}=require('./git-workspace');

function localPath(dir) {
  return typeof dir==='string' && path.isAbsolute(dir) && !/^[\\/]{2}|[\x00-\x1f]/.test(dir);
}

// Terminal output is only a suggestion. Never run Git merely because an OSC arrived.
function observe(term) {
  for (const code of [7,9]) term.vt.parser.registerOscHandler(code,data=>{
    if (term.meta?.remoteRun || (code===9 && !data.startsWith('9;'))) return false;
    try {
      const dir=code===9?data.slice(2).replace(/^"|"$/g,''):fileURLToPath(data);
      if (localPath(dir)) term.gitShellFolder=path.normalize(dir);
    } catch {}
    return false;
  });
}

function describe(hub,t) {
  const sid=hub.termSessionId?.(t);
  const doc=sid && hub.index?.get(sid);
  const files=doc?._work?.files || doc?.msgs?.at(-1)?.workResult?.files || [];
  const edits=new Set();
  for (const file of files) {
    if (localPath(file?.path)) edits.add(path.dirname(file.path));
    if (edits.size===5) break;
  }
  return {ok:true,cwd:t.gitTarget || t.cwd,start:t.cwd,revision:t.gitTargetRevision || 0,
    shell:t.gitShellFolder,edits:[...edits]};
}

async function target(hub,store,input,write) {
  const current=()=>owner(hub,input.term,input.startedAt);
  const t=current();
  if (t.meta?.remoteRun) throw Error('원격 세션의 경로는 해당 호스트에서 확인하세요.');
  if (write) {
    let root;
    if (!input.reset) {
      if (!localPath(input.cwd)) throw Error('이 PC의 절대 경로를 선택하세요.');
      root=await store.resolveRepoRoot(input.cwd);
    }
    if (current()!==t || (t.gitTargetRevision || 0)!==input.revision)
      throw Error('다른 창에서 대상이 바뀌었습니다. Git 화면을 다시 여세요.');
    t.gitTarget=root;
    t.gitTargetRevision=(t.gitTargetRevision || 0)+1;
  }
  const info=describe(hub,t);
  const sid=hub.termSessionId?.(t);
  const doc=sid && hub.index?.get(sid);
  const edits=await require('./git-session-files')(doc,t.cwd,t.gitTarget || (info.revision ? t.cwd : null));
  if (current()!==t || (t.gitTargetRevision || 0)!==info.revision)
    throw Error('Git 대상이 바뀌었습니다. 새로고침하세요.');
  return {...info,...edits,pinned:!!t.gitTarget};
}
module.exports={observe,target};
