'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {pages}=require('./project-wiki-pages');

const wikiFile=(dir,id)=>path.join(dir,'data','project-wiki',createHash('sha256').update(id).digest('hex')+'.json');

// Project ids are not paths. Only the active project's document is cached.
function projectWiki(hub){
  let last;
  return function open(id,write){
    if(!id || !hub.baseDir)return;
    const project=hub.projects.getProject?hub.projects.getProject(id):hub.projects.list().find(p=>p.id===id);
    if(!project || project.id!==id)return;
    const file=wikiFile(hub.baseDir,id);
    const stat=fs.statSync(file,{throwIfNoEntry:false});
    if(last?.id!==id || last?.mtime!==stat?.mtimeMs || write){
      const doc=stat?JSON.parse(fs.readFileSync(file,'utf8')):{id,note:'',wiki:[],wikiTrash:[],wikiVersions:[]};
      if(doc.id!==id || !Array.isArray(doc.wiki) || !Array.isArray(doc.wikiVersions))
        throw Error('프로젝트 위키 저장 파일을 확인하세요.');
      const persist=pages(file)(doc);
      const save=()=>{
        const now=fs.statSync(file,{throwIfNoEntry:false});
        if(stat?.mtimeMs!==now?.mtimeMs || stat?.ino!==now?.ino)
          throw Error('위키가 변경되었습니다. 최신 문서를 다시 열어 주세요.');
        persist();
      };
      last=write?null:{id,mtime:stat?.mtimeMs,doc};
      return {doc,save};
    }
    return {doc:last.doc};
  };
}
projectWiki.remove=(dir,id)=>{
  const file=wikiFile(dir,id),folder=file+'.pages';
  fs.rmSync(file,{force:true});
  if(!fs.existsSync(folder) || !fs.lstatSync(folder).isDirectory())return;
  for(const name of fs.readdirSync(folder))if(/^[a-f0-9]{64}\.json$/.test(name))fs.rmSync(path.join(folder,name),{force:true});
  if(!fs.readdirSync(folder).length)fs.rmdirSync(folder);
};
module.exports=projectWiki;
