'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const digest=k=>require('node:crypto').createHash('sha256').update(k).digest('hex');
module.exports=async({cwd,key,h,get,file})=>{
  a.match(path.basename(cwd),/^pj-read-/);
  const p={name:'sample',cwd,revision:3,termIds:[],tasks:[],agent:'codex'};
  const docs={projects:[{...p,id:'open'},{...p,id:'keep',archivedAt:1},{...p,id:'drop',archivedAt:1}],
    links:{keep:{ids:['manual']},drop:{ids:['shared']},open:{ids:['shared']}}};
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify(docs),{flag:'wx'});
  const wiki=id=>cwd+'/data/project-wiki/'+digest(id)+'.json';
  const blob=id=>wiki(id)+'.pages/'+digest('fixture')+'.json';
  for(const id of ['keep','drop']){
    fs.mkdirSync(path.dirname(blob(id)),{recursive:true});
    fs.writeFileSync(wiki(id),JSON.stringify({id,wiki:[{blob:digest('fixture')}],wikiVersions:[]}));
    fs.writeFileSync(blob(id),JSON.stringify('fixture'));
  }
  fs.writeFileSync(cwd+'/workspace.txt','kept');
  const remove=async(id,opts,status,headers={},route='projects/remove')=>{
    const r=await h.api(route,{method:'DELETE',body:JSON.stringify({id,revision:3,...opts}),
      headers:{'x-token':key,'content-type':'application/json',...headers}});
    const body=await r.json();
    a.equal(r.status,status,body.error||r.status);
    return body;
  };
  await remove('open',{},409);
  await remove('keep',{revision:2},409);
  await remove('keep',{deleteWiki:1},400);
  await remove('keep',{},403,{'x-hub-relay-role':'full'});
  a.equal((await remove('keep',{},200)).removed,0);
  a.ok(fs.existsSync(wiki('keep'))&&fs.existsSync(blob('keep')));
  const archived=cwd+'/data/project-archive/'+digest('keep')+'.json';
  a.deepEqual(JSON.parse(fs.readFileSync(archived)).link.ids,['manual']);
  const status=await remove('drop',{deleteWiki:true,deleteConversations:true},200,{},'projects');
  a.deepEqual([status.removed,status.stopped,status.cleanupPending],[0,0,false]);
  a.ok(!fs.existsSync(wiki('drop'))&&!fs.existsSync(blob('drop')));
  a.equal(fs.readFileSync(cwd+'/workspace.txt','utf8'),'kept');
  const rows=(await get('')).projects;
  a.equal(rows.length,1);a.deepEqual(rows[0].sessionIds,['shared']);
  console.log('PASS local project archive, default preservation, opt-in removal, revision and shared ownership');
};
