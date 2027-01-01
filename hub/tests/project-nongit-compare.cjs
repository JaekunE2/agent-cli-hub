'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=async({p,root,run,id,a,use,file,h})=>{
  const files=p.locator('[data-result-files]'),button=p.locator('[data-result-changes]');
  const read=async()=>{
    const r=p.waitForResponse(r=>{
      const u=new URL(r.url());
      return u.pathname==='/api/projects/task-result'&&u.searchParams.get('changes')==='1';
    });
    await use(button);
    const response=await r;
    a.equal(response.status(),200);
    return response.json();
  };
  const changes=await read();
  a.equal(changes.source,'snapshot');
  a.equal(changes.snapshotId,run);
  a.equal(changes.total,3);
  a.deepEqual(changes.files,[{path:'new.txt',status:'A'},{path:'old.txt',status:'D'},{path:file,status:'M'}]);
  await files.getByText('시작·완료 스냅샷 비교 · 3개').waitFor();
  a.deepEqual(await files.locator('.badge').allTextContents(),['추가','삭제','수정']);
  await files.locator('code').filter({hasText:'old.txt'}).waitFor();
  a.deepEqual(await files.locator('button').allTextContents(),['new.txt',file]);
  a.ok(await files.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  const folder=path.join(root,'snapshots',id,run,'finish');
  a.equal(fs.realpathSync.native(folder),folder);
  a.ok(folder.startsWith(root+path.sep));
  const url='projects/task-result-file?'+new URLSearchParams({projectId:id,taskId:'card',run,path:file,raw:'1'});
  a.equal(await(await h.api(url)).text(),'changed by reply\n');
  a.equal((await h.api(url.replace('taskId=card','taskId=other'))).status,404);
  fs.renameSync(folder,folder+'.missing');
  try{
    const bad=await read();
    a.equal(bad.source,'unknown');
    a.deepEqual(bad.files,[]);
    await files.getByText('이 작업의 시작·완료 파일을 비교할 수 없습니다.').waitFor();
    a.equal(await files.locator('button').count(),0);
  }finally{fs.renameSync(folder+'.missing',folder)}
  a.deepEqual((await read()).files,changes.files);
  await use(files.getByRole('button',{name:file,exact:true}));
  await p.getByText('changed by reply',{exact:true}).first().waitFor();
  await p.keyboard.press('Escape');
};
