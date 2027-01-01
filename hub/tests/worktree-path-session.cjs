'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
module.exports=dir=>{
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true);
  const root=path.join(dir,'개인','합성 프로젝트');
  const worktree=path.join(root,'.hub-worktrees','dev_rust');
  const other=path.join(root,'.hub-worktrees','dev_side');
  const operator=path.join(root,'operator');
  const rel=path.join('소스','예제 한글.js');
  const file=path.join(worktree,rel);
  const doc=path.join(worktree,'문서.md');
  const report=path.join(root,'검증 결과.txt'),note=path.join(root,'등록한 문서.md');
  const image=path.join(worktree,'미리보기.png'),sheet=path.join(worktree,'검토 표.csv');
  require('./phase-office-assets.cjs')(dir,'sheet');
  for(const cwd of [operator,worktree,other]){
    fs.mkdirSync(path.join(cwd,'소스'),{recursive:true});
    fs.writeFileSync(path.join(cwd,rel),'첫 줄\n둘째 줄\n'+path.basename(cwd)+'\n마지막');
  }
  fs.writeFileSync(image,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64'));
  fs.writeFileSync(report,'허용한 산출물');
  fs.writeFileSync(note,'# 허용한 문서');
  fs.writeFileSync(doc,'# 합성 문서');
  fs.writeFileSync(sheet,'순서,점검\n1,"한글, 표"\n');
  const uri=file=>pathToFileURL(file).href;
  const links={
    절대:uri(file),절대행:uri(file)+'#L3',
    상대:rel,상대행:'./'+rel.replaceAll('\\','/')+'#L3',
    문서:uri(doc),산출물:uri(report),등록문서:uri(note),
    형제:uri(path.join(other,rel)),형제행:uri(path.join(other,rel))+'#L3',
    일반절대:file,일반절대행:file.replaceAll('\\','/')+':3',그림:uri(image),표:uri(sheet)
  };
  const text=Object.entries(links).map(([k,v])=>'['+k+']('+v+')').join('\n');
  const sessions=[worktree,operator].map((cwd,index)=>{
    const sid=id(index+1);
    const lines=fs.readFileSync(cli,'utf8').trim().split('\n').slice(0,2).map(JSON.parse);
    lines[0].payload.cwd=cwd;
    lines.push({type:'response_item',timestamp:new Date().toISOString(),
      payload:{type:'message',role:'assistant',content:[{type:'output_text',text}]}});
    const filename=cli.replace(id(1),sid);
    fs.writeFileSync(filename,lines.map(l=>JSON.stringify(l)).join('\n')+'\n');
    return {sid,cwd};
  });
  fs.writeFileSync(path.join(dir,'artifacts-store.json'),JSON.stringify({
    [id(1)]:{pinned:[report,note].map(path=>({path,addedAt:Date.now()})),hidden:[]}
  }));
  return {sessions,file,rel,other,doc,report,image,note,sheet};
};
