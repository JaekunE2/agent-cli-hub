'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const hash=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
module.exports=async({api,dir,write})=>{
  const id='wiki-project',url='project-wiki?id='+id,index=url+'&view=index';
  const file=path.join(dir,'data','project-wiki',hash(id)+'.json');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const storage={
    pack(doc){
      const pagesDir=file+'.pages';
      fs.mkdirSync(pagesDir,{recursive:true});
      for(const k of ['wiki','wikiVersions','wikiTrash'])for(const p of doc[k]||[]){
        if(typeof p.body==='string'){
          const key=hash(p.body);
          fs.writeFileSync(path.join(pagesDir,key+'.json'),JSON.stringify(p.body));
          if(k==='wiki'){
            p.links=[...new Set([...p.body.matchAll(/\[\[([^\[\]\n]{1,80})\]\]/g)].map(m=>m[1].trim().toLowerCase()))];
            p.terms=[...new Set(p.body.toLowerCase().match(/[\p{L}\p{N}_-]{2,40}/gu)||[])].slice(0,160);
          }
          delete p.body;p.blob=key;
        }
      }
      doc.formatVersion=2;
      fs.writeFileSync(file,JSON.stringify(doc));
    },
    expand(doc){
      for(const k of ['wiki','wikiVersions','wikiTrash'])for(const p of doc[k]||[]){
        if(p.blob&&typeof p.body!=='string'){
          p.body=JSON.parse(fs.readFileSync(path.join(file+'.pages',p.blob+'.json'),'utf8'));
        }
      }
    }
  };
  const page={title:'글',id:'one',parent:'home',updatedAt:11,format:'markdown',body:'본문'};
  const original={id,note:'[[글]]',noteAt:1,wiki:[page],wikiVersions:[],wikiTrash:[]};
  storage.pack(structuredClone(original));
  const block=file+'.pages/'+hash(page.body)+'.json';
  a.equal((await api(index)).pages[1].body,undefined);
  const q=url+'&view=page&page=one';
  a.deepEqual((await api(q)).page.refs,['home']);
  fs.writeFileSync(block,'"damaged"');
  await api(index);
  await api(q,null,503);
  fs.writeFileSync(block,JSON.stringify(page.body));
  await api(index,{...page,action:'save',body:'수정'});
  const read=JSON.parse(fs.readFileSync(file));
  storage.expand(read);
  a.equal(read.wiki[0].body,'수정');
  a.equal(read.wikiVersions[0].body,page.body);
  const backup=await api(url+'&view=backup');
  const restore=(backup,status)=>api(index,{action:'import',backup},status);
  await restore(backup,409);
  const clean={id,note:'',wiki:[],wikiTrash:[],wikiVersions:[]};
  write('data/project-wiki/'+hash(id)+'.json',clean);
  await restore({...backup,wiki:[{...page,parent:'one'}]},400);
  await restore({...backup,id:'another'},400);
  await restore(backup);
  a.deepEqual(await api(url+'&view=backup'),backup);
  await api('project-wiki?id=missing',null,404);
  console.log('PASS project wiki reads only selected blobs, detects corruption and restores validated backups');
};
