'use strict';

// Run only named operations in the initiating terminal's own worktree.
const path = require('node:path');
const busy = new Set();
module.exports = async function sessionGit(hub, input, checkpoints, run) {
  const {canonical,owner,peers}=require('./git-workspace');
  const active=()=>{
    const t=owner(hub,input.term,input.startedAt);
    if ((t.gitTargetRevision || 0)!==(input.targetRevision || 0))
      throw Error('Git 대상이 변경되었습니다. 화면을 다시 여세요.');
    return t;
  };
  const term=active();
  const cwd = term.gitTarget || term.cwd;
  const root = await checkpoints.resolveRepoRoot(cwd);
  if (!input.root || typeof input.root!=='string' || !path.isAbsolute(input.root) || path.relative(canonical(root),canonical(input.root))) throw Error('세션의 작업 폴더를 다시 확인하세요.');
  if (busy.has(root)) throw Error('이 폴더의 Git 작업이 진행 중입니다.');
  busy.add(root);
  try {
    const git = async (...args) => (await run('git', args, {
      cwd:root, timeout:45000, env:{GIT_EDITOR:'true',GIT_SEQUENCE_EDITOR:'true',GCM_INTERACTIVE:'Never',GIT_SSH_COMMAND:'ssh -o BatchMode=yes'}
    })).stdout.trimEnd();
    if (['issues','jobs','trace'].includes(input.action)) {
      const site=await require('./forge').repository(root);
      const head=await git('rev-parse','--verify','HEAD');
      const data=await require('./gitlab-session')(site,input,head);
      if (active()!==term || !await site.unchanged() || head!==await git('rev-parse','HEAD'))
        throw Error('세션이나 커밋이 변경되었습니다.');
      return {ok:true,...data};
    }
    const lines = s => s.split(/\r?\n/).filter(Boolean);
    const [branch,head,refs,stash,dirty,shared,work,hosts,prunable] = await Promise.all([
      git('branch','--show-current'), git('rev-parse','--verify','HEAD'),
      git('for-each-ref','--format=%(refname)','refs/heads','refs/remotes'),
      git('stash','list','--format=%H %s','-n','30'),
      git('status','--porcelain=v1','-z'),
      peers(hub,root,checkpoints,term),require('./git-conflicts')(git,root),
      git('remote'),
      git('for-each-ref','--merged=HEAD','--format=%(refname:strip=2)%09%(objectname)%09%(worktreepath)','refs/heads/hub-task'),
    ]);
    const local=[], remote=[], tracking=[];
    const remotes=lines(hosts).filter(r=>!r.startsWith('-'));
    const merged=lines(prunable).flatMap(line=>{
      const [id,tip,dir]=line.split('\t');
      return !dir && /^hub-task\/[a-f0-9]{8}$/.test(id) && id!==branch ? [{id,tip}] : [];
    });
    for (const ref of lines(refs)) {
      if (ref.startsWith('refs/heads/')) local.push(ref.slice(11));
      else if (!ref.endsWith('/HEAD')) {
        const name=ref.slice('refs/remotes/'.length);
        if (remotes.some(r=>name.startsWith(r+'/'))) tracking.push(name);
        if (name.startsWith('origin/')) remote.push(name.slice(7));
      }
    }
    const saves = lines(stash).map(s=>({id:s.split(' ')[0],label:s.slice(s.indexOf(' ')+1)}));
    if (input.action === 'list') return {ok:true,...work,branch,head,local,remote,remotes,tracking,merged,saves,shared,dirty:!!dirty};
    if (active()!==term || cwd !== (term.gitTarget || term.cwd) || head !== input.head || branch !== input.branch)
      throw Error('브랜치나 커밋이 변경되었습니다. 다시 확인하세요.');
    if ((hub.termInfo?.(term) || term).status === 'busy' && input.action !== 'fetch') throw Error('작업 종료 후 다시 시도하세요.');
    if (work.rebase || work.conflicts.length || ['rebase','continue','abort','ours','theirs','resolved'].includes(input.action)) {
      if (shared) throw Error('다른 세션과 공유 중인 폴더에서는 실행할 수 없습니다.');
      try {
        await require('./git-rebase')(git,input,{...work,local,dirty});
      } catch (error) {
        if (error.code && (await require('./git-conflicts')(git,root)).conflicts.length)
          return {ok:true,paused:true};
        throw error;
      }
      return {ok:true};
    }
    await require('./git-session-action')(git,input,{local,remote,remotes,tracking,merged,saves,shared,dirty});
    return {ok:true};
  } catch (e) {
    if (e.code != null || e.stderr) throw Error('Git 작업을 마치지 못했습니다. 원격 인증, 브랜치 상태와 충돌 여부를 확인하세요.');
    throw e;
  } finally { busy.delete(root); }
};
