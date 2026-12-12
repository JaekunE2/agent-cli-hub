'use strict';
const {privateText}=require('./chbook-client');
const {paged}=require('./forge');

module.exports=async function reviews(site,number,commit) {
  const pr='/pulls/'+number, sort='/comments?sort=created&direction=asc';
  const paths=site.lab ? [['note','/merge_requests/'+number+'/notes?order_by=created_at&sort=asc']] :
    [['inline',pr+sort],['review',pr+'/reviews'],['discussion','/issues/'+number+sort]];
  const groups=await Promise.all(paths.map(async ([kind,path])=>{
    const rows=await paged(site.call,path,'id');
    return rows.filter(n=>!n.system && typeof n.body==='string' && n.body.trim() &&
      !['PENDING','DISMISSED'].includes(n.state)).map(n=>{
      const pos=n.position;
      const path=n.path || pos?.new_path || pos?.old_path;
      const line=n.line || pos?.new_line || pos?.old_line;
      const sha=n.commit_id || pos?.head_sha;
      const stale=!!(commit && sha && sha!==commit);
      const id=kind==='review'||kind==='discussion'?kind+':'+n.id:n.id;
      const raw=[path,line,n.body].filter(Boolean).join(' ');
      return {id,kind,stale,text:privateText.test(raw)?'[민감한 내용 생략]':raw.slice(0,1500)};
    });
  }));
  return groups.flat();
};
