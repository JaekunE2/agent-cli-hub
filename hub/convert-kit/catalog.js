const fs=require('node:fs'),path=require('node:path');
const filee=require('./filee');
function jelly(root){
  const {tools}=JSON.parse(fs.readFileSync(path.join(root,'jelly/out/tools.json'),'utf8'));
  return tools.filter(t=>/^[a-z0-9-]+\/[a-z0-9-]+$/.test(t.id));
}
async function catalog(root,[engine,query='',offset='0']){
  if(!['filee','jelly'].includes(engine)||!/^\d+$/.test(offset))throw Error('catalog filee|jelly [search] [offset]');
  const list=engine==='filee'?(await filee.formats(root,'')).formats:jelly(root);
  const hits=list.filter(t=>[t.id,t.category,t.title,t.name,...(t.extensions||t.keywords||[])].join(' ').toLowerCase().includes(query.toLowerCase()));
  const start=Number(offset);
  return {engine,total:list.length,matches:hits.length,next:start+30<hits.length?start+30:null,
    items:hits.slice(start,start+30).map(t=>engine==='filee'?t:{id:t.id,title:t.title,input:t.accepts?.kinds,output:t.produces?.kinds})};
}
module.exports={catalog,jelly};
