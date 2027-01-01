'use strict';
const a=require('node:assert/strict'),path=require('node:path');
process.env.HUB_ARTIFACT_OPEN_DRYRUN='1';
require('./phase-fixture.cjs')(require('./worktree-path-session.cjs'),async({open,data,server})=>{
  const [root,operator]=data.sessions;
  const read=(cwd,file)=>server.api('code/file?'+new URLSearchParams({cwd,path:file}));
  for(const file of [data.file,data.rel]){
    const r=await read(root.cwd,file);
    a.equal(r.status,200);
    const json=await r.json();
    a.ok(path.normalize(json.abs)===data.file&&path.normalize(json.root)===root.cwd);
    a.equal(json.content.split('\n')[2],'dev_rust');
  }
  for(const [cwd,file] of [[operator.cwd,data.file],[root.cwd,path.join(data.other,data.rel)]]){
    const r=await read(cwd,file);
    a.equal(r.status,403);
    a.match((await r.json()).error,/작업 폴더 밖/);
  }
  const list=await (await server.api('artifacts?session='+root.sid)).json();
  a.ok(list.items.some(it=>it.path===data.report));
  for(const width of [1280,390]){
    const mobile=width===390,reads=[],writes=[];
    const p=await open(width,async p=>{
      await p.route('**/api/artifacts/open-native*',r=>r.abort());
      p.on('request',r=>{
        const u=new URL(r.url());
        if(/^\/api\/(?:code\/(?:preview|file)|artifact-file)$/.test(u.pathname))reads.push(u);
        if(u.pathname==='/api/artifacts/open-native'||r.method()==='POST'&&
          /^\/api\/(?:artifacts|code)\//.test(u.pathname))writes.push(u.pathname);
      });
    },mobile);
    const jump=async({sid,cwd})=>{
      await p.evaluate(id=>select({kind:'recent',id},'chat',true),sid);
      await p.waitForFunction(cwd=>HUB_CODE.activeWorkspaceCwd()===cwd,cwd);
      await p.getByRole('link',{name:'절대행',exact:true}).waitFor();
    };
    await jump(root);
    await require('./worktree-path-markdown.cjs')(p);
    await require('./worktree-path-links.cjs')({p,mobile,data,jump,reads});
    await require('./worktree-path-race.cjs')({p,mobile,data,jump});
    a.deepEqual(writes,[]);
    await p.close();
    console.log('PASS scoped worktree links, previews, blocked siblings and late reads',width);
  }
}).catch(e=>{
  console.error((e.code&&e.code!=='ERR_ASSERTION'?e.code:e.message.split('?')[0].slice(0,220)),
    e.stack?.match(/worktree-path-[\w-]+\.cjs:\d+/g));
  process.exitCode=1;
});
