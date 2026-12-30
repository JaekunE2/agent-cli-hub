'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,git,read,write,api,file,list,save,text})=>{
  const act=async (code,extra={})=>{
    const {body}=await read(false);
    const start=Date.now();
    try{return await api(false,'checkpoint/restore',{...body,checkpointId:save.checkpoint.id,...extra},code)}
    finally{console.log('Restore request expected',code,'elapsed ms',Date.now()-start)}
  };
  write('other','independent staged file\n');
  git('add','--','other');
  const before=git('write-tree');
  write('later','needs backup\n');
  const exclude=dir+'/.git/info/exclude';
  fs.mkdirSync(path.dirname(exclude),{recursive:true});
  fs.writeFileSync(exclude,'new.txt\n');
  write('new.txt','ignored file that must survive');
  await act(409);
  a.equal(text('new.txt'),'ignored file that must survive');
  a.equal(text('later'),'needs backup\n');
  fs.renameSync(dir+'/new.txt',path.join(path.dirname(dir),'kept-ignored'));
  fs.writeFileSync(exclude,'');
  const id=await act(200);
  a.equal(text('new.txt'),'새 파일\n세 줄\n끝');
  a.equal(text(file),'one\ntwo\nthree\n');
  a.equal(git('write-tree'),before);
  a.equal(id.removedCount,1);
  a(!fs.existsSync(dir+'/later'));
  a.equal(git('show',id.backup.treeSha+':later'),'needs backup');
  a.equal((await list()).checkpoints[0].id,id.backup.id);
  await act(409,{checkpointId:'wrong'});
  a.equal(git('write-tree'),before);
  console.log('PASS worktree restore rejects unbacked ignored files, restores only captured paths, preserves staging');
};
