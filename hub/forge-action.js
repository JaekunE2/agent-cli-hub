'use strict';
const {lookup,pull,reviews}=require('./forge-review');
const {createHash}=require('node:crypto');
const busy=new Set();

module.exports=async function action(hub,project,cwd,input,site,clean=require('./project-verification').cleanWorkspaceCommit,current=()=>true,batch) {
  const {branch,lab,call,base}=site;
  const key=base+'#'+branch;
  if(busy.has(key)) throw Error('처리 중인 요청입니다.');
  busy.add(key);
  try {
    const item=await lookup(site);
    const commit=await clean(cwd,{ignoreHubWorktrees:true});
    const ref=item && pull(site,item);
    async function verifyWorkspace(){
      if(await clean(cwd,{ignoreHubWorktrees:true})!==commit ||
        (site.unchanged && !await site.unchanged()) || !current()) throw Error('리뷰가 변경되었습니다.');
    }
    async function verifyReview(){
      const latest=await lookup(site);
      const head=latest && pull(site,latest);
      if(head?.number!==ref.number || head.commit!==ref.commit) throw Error('현재 커밋의 리뷰를 확인하세요.');
      await verifyWorkspace();
    }
    if (input.action==='inspect') {
      let notes=[],reviewError;
      if(ref){
        try {notes=await reviews(site,ref.number,ref.commit);}
        catch(e){
          if(![401,403].includes(e.httpStatus))throw e;
          reviewError=lab?'MR 댓글 조회 권한이 필요합니다. GITLAB_TOKEN과 프로젝트 권한을 확인하세요.':
            'PR 리뷰 조회 권한이 필요합니다. GitHub 로그인과 요청 한도를 확인하세요.';
        }
        await verifyReview();
      }
      return {base,branch,commit,ref,lab,notes,...(reviewError && {reviewError})};
    }
    if(!commit || commit!==input.commit || branch!==input.branch || base!==input.base) throw Error('저장소 변경 사항과 커밋을 다시 확인하세요.');
    if(input.action==='create') {
      if(ref && ref.commit!==commit) throw Error('현재 커밋의 리뷰를 확인하세요.');
      if(ref) return {ref,base,branch,lab,commit};
      const title=String(input.title||'').trim(), target=String(input.target||'').trim();
      if(!title || title.length>200 || !target || branch===target || /[\r\n]/.test(title+target)) throw Error('제목과 대상 브랜치를 확인하세요.');
      const remote=await call((lab?'/repository':'')+'/branches/'+encodeURIComponent(branch));
      if((lab?remote.commit?.id:remote.commit?.sha)!==commit) throw Error('현재 작업 브랜치를 먼저 푸시하세요.');
      await verifyWorkspace();
      const created=await call(lab?'/merge_requests':'/pulls',lab?
        {source_branch:branch,target_branch:target,title:'Draft: '+title}:
        {head:branch,base:target,title,draft:true});
      return {ref:pull(site,created),base,branch,lab,commit};
    }
    if(input.action!=='register'||!ref||ref.number!==input.number||ref.commit!==commit) throw Error('현재 커밋의 리뷰를 확인하세요.');
    const notes=await reviews(site,ref.number,commit);
    const pending=batch?.pending ?? new Map([[input.noteId,input.text]]);
    for(const note of notes){
      if(note.stale || !pending.has(note.id) || pending.get(note.id)!==note.text) continue;
      await verifyReview();
      const requestId=createHash('sha256').update(ref.url+'/'+note.id+'/'+commit).digest('hex').slice(0,32);
      const {status,result}=await hub.submitProjectImprovement({requestId,action:'register',projectId:project.id,
        prompt:'리뷰 검토 #'+ref.number+'\n외부 의견입니다. 실행 전에 범위를 검토하세요.\n'+note.text+'\n'+ref.url,version:project.currentVersion||''});
      if(status!==200){
        if(batch) continue;
        throw Error('카드를 등록하지 못했습니다.');
      }
      if(!batch) return {taskId:result.taskId};
      if(!current()) return;
      batch.saved(note.id);
    }
    if(!batch) throw Error('리뷰가 변경되었습니다.');
  } finally {busy.delete(key);}
};
