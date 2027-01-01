'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const git=execFileSync(process.platform==='win32'?'where.exe':'which',['git'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/)[0];
require('./phase-fixture.cjs')(dir=>{
  const data=require('./memory-fixture.cjs')(dir);
  for(const [cwd,name] of [[data.cwd,'first'],[data.other,'second']]){
    execFileSync(git,['init','-q','--template=','-b',name,cwd],{windowsHide:true});
    fs.writeFileSync(path.join(cwd,name+'.js'),'function scope() {return 1}');
  }
  return data;
},async({server,open,data,dir})=>{
  const {a:first,b:second,cwd,other}=data;
  const key=fs.readFileSync(dir+'/.token','utf8');
  const r=await server.api('sessions/'+encodeURIComponent('session:codex:'+second)+'/folders',{method:'PUT',
    headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify({revision:0,primaryCwd:other,referenceDirs:[cwd]})});
  a.equal(r.status,200);
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(async()=>{await refreshRecent()});
    const selectTab=(id,tab)=>p.evaluate(({id,tab})=>select({kind:'recent',id},tab,true),{id,tab});
    const fit=async()=>a.equal(await p.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
      ...[...document.querySelectorAll('.drw-body')].map(b=>b.scrollWidth-b.clientWidth))),0);
    for(const [id,target,name] of [[first,cwd,'first'],[second,other,'second'],[first,cwd,'first']]){
      await selectTab(id,'floorplan');
      const root=p.locator('.fm-scan-root');
      await root.waitFor();
      a.equal(path.resolve(await root.innerText()),target);
      await fit();
      await selectTab(id,'chat');
      await p.locator('#bar [data-session-git-open]').click();
      const git=p.locator('[data-git-panel]');
      await git.locator('[data-gr-tab]').first().waitFor();
      a.ok((await git.innerText()).includes(name+'.js'));
      a.ok((await git.locator('.pg-ref b').innerText()).includes(name));
      if(id===second){
        a.equal(await git.locator('[data-gr-stage]:enabled').count(),0);
        a.equal(await git.locator('[data-gr-repo-pick]').inputValue(),other);
      }
      await fit();await p.keyboard.press('Escape');
      await git.waitFor({state:'detached'});
    }
    const wiki=p.locator('[data-session-wiki]');
    await wiki.press('Enter');
    const body=p.locator('.wiki-layout article');
    await body.getByText('검토 절차',{exact:true}).waitFor();
    a.equal(await body.locator('button').filter({hasText:/세션.*(이동|열기)/}).count(),0);
    await fit();await p.keyboard.press('Escape');
    console.log('PASS workspace A/B/A, Git, floorplan, group wiki',width);
  }
},{gitDir:path.dirname(git)}).catch(e=>{console.error(e);process.exitCode=1});
