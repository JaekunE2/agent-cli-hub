'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
module.exports=async({get,host,cwd,key},{dir,id,old,write})=>{
  const view=await get('/api/git/review?id='+id+'&view=changes',{},'GET','full');
  a.equal(view.status,200);
  const root=JSON.parse(view.body).root;
  a.match(root,/^hub-git\/[0-9a-f]{32}$/);
  const api=async(op,params={},status=200,role='full')=>{
    const payload={cwd:root,...params};
    const save=op==='operation'||Object.hasOwn(payload,'content');
    const url='/api/code/'+op+(save?'':'?'+new URLSearchParams(payload));
    const res=await get(url,{},save?'POST':'GET',role,save?Buffer.from(JSON.stringify(payload)).toString('base64'):'');
    const raw=res.body.toString();
    a.equal(res.status,status,op+' response '+raw.slice(0,160));
    a(!raw.includes(JSON.stringify(cwd).slice(1,-1))&&!raw.includes('fixture-only'));
    return JSON.parse(raw);
  };
  const path='new.txt';
  await require('./native-code-settings.cjs')({api,host,key,dir,id,root,write});
  const local=await host.api('code/file?'+new URLSearchParams({cwd:dir,path}));
  a.equal((await local.json()).abs,p.join(dir,path));
  const tree=await api('tree');
  a(tree.items.some(x=>x.name===path));
  a(!tree.items.some(x=>x.name==='.env'||x.name==='.git'));
  await api('tree',{},403,'readonly');
  await api('tree',{cwd:dir},403);
  for(const name of ['../.token','.git/config','.env','AUX.txt','a:b','bad./x',dir+'\\new.txt']){
    await api('file',{path:name},403);
  }
  await api('file',{path:'binary.bin'},415);
  a((await api('find',{q:'nwt'})).files.includes(path));
  const hits=await api('search',{regex:1,q:'^새\\s파일'});
  a.equal(hits.matches[0].line,1);
  await api('search',{q:'[',regex:1},400);
  const url='/api/code/preview?'+new URLSearchParams({cwd:root,path:'other',raw:1});
  const raw=await get(url,{range:'bytes=1-3'},'GET','full');
  a.equal(raw.status,206);
  a.equal(raw.body.toString(),'han');
  a.equal((await api('preview',{path})).kind,'text');
  await require('./native-code-edit.cjs')(api,{root,path,dir,write});
  a.deepEqual(fs.readFileSync(p.join(dir,'.git/index')),old);
  if(process.argv.includes('--code-ui'))await require('./native-code-browser.cjs')({host,get,key},{id,dir});
  console.log('PASS workspace local / paired editor, range, security and recovery');
};
