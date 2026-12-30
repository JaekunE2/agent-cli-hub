'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({git,dir,write,head,ref,p,save,post,remote,t})=>{
  const rows=[t];
  for(const id of ['b','c']){
    const f=id+'.txt';
    write(f,id+'\n');git('add','--',f);
    const mergeCommit=git('commit-tree',git('write-tree'),'-p',head,'-m',id);
    git('restore','--staged','--',f);
    fs.unlinkSync(path.join(dir,f));
    rows.push({...t,id,title:id,writePaths:[f],mergeCommit});
  }
  const batch={mergeTaskIds:['a','b','c']};
  save(rows);
  const first=await post();
  a.deepEqual(first.mergeCandidates.map(r=>r.id),['b','c']);
  a.equal((await remote(batch)).status,403);
  await post({mergeTaskIds:['a','a']},409);
  await post({mergeTaskIds:['b','a']},400);
  await post({mergeTaskIds:['a','bogus']},409);
  await post({mergeTaskIds:['a','b'],confirmMerge:first.confirmMerge},400);
  for(const invalid of [{version:99},{writePaths:['OTHER','b.txt']},{stage:'doing'},
    {startBase:{ref,commit:t.mergeCommit}},{scopeAlert:{files:1}},{reviewStatus:'rejected'}]){
    save([t,{...rows[1],...invalid},rows[2]]);
    await post(batch,409);
  }
  save(rows);
  const before=git('count-objects','-v'),refs=git('show-ref');
  const preview=await post(batch);
  a.equal(git('count-objects','-v'),before);
  a.equal(git('show-ref'),refs);a.equal(git('rev-parse','HEAD'),head);
  a.equal(git('status','--porcelain'),'');
  a.equal(preview.preview.batch.length,3);
  a.equal(preview.preview.fileCount,3);
  a.match(preview.preview.tree,/^[0-9a-f]{40,64}$/);
  save(rows);
  await post({confirmMerge:preview.confirmMerge},409);
  const second=await post(batch);
  write('b.txt','local\n');
  await post({confirmMerge:second.confirmMerge},409);
  a.equal(fs.readFileSync(path.join(dir,'b.txt'),'utf8'),'local\n');
  a.equal(git('rev-parse','HEAD'),head);
  fs.unlinkSync(path.join(dir,'b.txt'));
  const plan=await post(batch);
  const result=await post({confirmMerge:plan.confirmMerge});
  a.equal(result.integrated,true);
  a.equal(git('rev-parse','HEAD^{tree}'),plan.preview.tree);
  a.equal(git('symbolic-ref','HEAD'),ref);
  a.equal(git('status','--porcelain'),'');
  a.deepEqual(git('show','-s','--format=%P','HEAD').split(' '),[head,...rows.map(r=>r.mergeCommit)]);
  await post({confirmMerge:plan.confirmMerge},409);
  console.log('PASS disjoint 3-task merge, reject drift, conflicts, stale approval, remote and duplicate IDs, no preview writes');
};
