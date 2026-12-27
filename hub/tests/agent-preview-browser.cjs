'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const exec=require('node:util').promisify(require('node:child_process').execFile);
(async()=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'agent-check-'));
  const term={id:1,startedAt:100,exited:null,cwd:root,agent:'codex'};
  const route=require('../preview-routes')({baseDir:root,terms:new Map([['1',term]]),workspaceExecution:{plan:async()=>{}}});
  const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname==='/api/overview' && req.headers['x-token']==='fixture') {
      send(res,200,{terms:[term]});return true;
    }
    return route(url.pathname,req,res,send);
  });
  const browser=await chromium.launch();
  let pending;
  const page=await browser.newPage();
  try {
    page.on('pageerror',e=>console.error(e.message));
    page.setDefaultTimeout(7000);
    const cli=async (...args)=>{
      const {stdout}=await exec(process.execPath,[require.resolve('../ccd'),'preview','--session','t:1',...args],
        {cwd:root,windowsHide:true,env:{...process.env,CCD_TOKEN:'fixture',CCD_BASE:app.url}});
      return JSON.parse(stdout);
    };
    fs.writeFileSync(path.join(root,'index.html'),'<input><button onclick="if(document.querySelector(\'input\').value) this.innerText=42">send</button>');
    fs.writeFileSync(path.join(root,'test.json'),JSON.stringify({entry:'index.html',actions:[
      {type:'fill',selector:'input',text:'nonsecret'},{type:'click',selector:'button'}],expected:'42'}));
    await page.goto(app.url);
    pending=cli('--file','test.json','--record','--pause');
    pending.catch(e=>console.error('Preview CLI:',e.stderr || e.message));
    await page.evaluate(()=>openPreviewLab({term:1,startedAt:100}));
    await page.getByText('에이전트 실행 및 최근 검증 기록').click();
    // Open before Chromium starts. The empty view should discover the new run.
    await page.getByText('실시간 보기',{exact:false}).click();
    await page.getByText('계속',{exact:true}).waitFor();
    await page.locator('.preview-lab details .lab-screen img').click({position:{x:12,y:9}});
    await page.getByText(/직접 조작 1회/).waitFor();
    await page.getByText('계속',{exact:true}).click();
    const report=await pending;
    assert.equal(report.assisted,true);
    assert.equal(report.replayable,false);
    assert.ok(report.passed && report.video);
    assert.equal(report.devices.length,2);
    const again=await cli('history');
    assert.equal(again.reports[0].id,report.id);
    assert.doesNotMatch(JSON.stringify(again),/nonsecret/);
    await page.goto(app.url);
    await page.evaluate(()=>openPreviewLab({term:1,startedAt:100}));
    await page.getByText('에이전트 실행 및 최근 검증 기록').click();
    await page.locator('[data-reports] button').click();
    await page.locator('[data-videos] a').waitFor();
    assert.equal(await page.locator('.preview-lab details figure img').count(),2);
    const file=path.join(root,'index.html');
    const good=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,good+'<input><script>throw new TypeError("private details")</script>');
    await assert.rejects(cli('--file','test.json'),e=>{
      const failure=JSON.parse(e.stdout);
      assert.equal(e.code,1);
      assert.ok(!failure.passed && failure.devices.length===2);
      for(const r of failure.devices) {
        assert.match(r.error,/1번째 입력 실패 · 같은 선택자에 2개/);
        assert.match(r.incidents.join(' '),/TypeError · index.html:1/);
      }
      assert.doesNotMatch(e.stdout,/private details|nonsecret/);
      return true;
    });
    const failed=(await cli('history')).reports[0];
    assert.ok(failed.replayable && !failed.passed);
    fs.writeFileSync(file,good);
    fs.renameSync(path.join(root,'test.json'),path.join(root,'archived.json'));
    const fixed=await cli('replay',failed.id);
    assert.equal(fixed.replayOf,failed.id);
    assert.ok(fixed.passed && fixed.id!==failed.id);
    const folder=path.join(root,'data','preview-history');
    for(const f of fs.readdirSync(folder))assert.doesNotMatch(fs.readFileSync(path.join(folder,f),'utf8'),/nonsecret/);
    const git=(...args)=>exec('git',args,{cwd:root,windowsHide:true});
    await git('init','-q');
    const serverCode=`const port=Number(process.env.PORT);
module.exports=(req,res)=>{
  if(!port)throw Error('port');
  if(req.url==='/save')throw new TypeError('sensitive input');
  res.setHeader('Content-Type','text/html');
  res.end('<button onclick="fetch(\'/save\').then(()=>this.textContent=42)">go</button>');
};`.replace("fetch('/save')","fetch(&quot;/save&quot;)");
    fs.writeFileSync(path.join(root,'app.cjs'),serverCode);
    await git('add','app.cjs');
    await git('-c','user.name=fixture','-c','user.email=test@localhost','commit','-qm','app');
    fs.writeFileSync(path.join(root,'test.json'),JSON.stringify({entry:'app.cjs',expected:'42',actions:[{type:'click',selector:'button'}]}));
    const runNode=()=>cli('--file','test.json','--node-app');
    await assert.rejects(runNode(),e=>/독립/.test(e.stderr));
    term.cwd=(await require('../preview-workspace').isolate(root)).cwd;
    let broken;
    await assert.rejects(runNode(),e=>{
      const failed=JSON.parse(e.stdout);
      broken=failed.id;
      assert.equal(failed.devices.length,2);
      for(const d of failed.devices)assert.match(d.incidents.join(' '),/TypeError · app.cjs:4/);
      assert.doesNotMatch(e.stdout,/sensitive input/);
      return true;
    });
    fs.writeFileSync(path.join(term.cwd,'app.cjs'),serverCode.replace("throw new TypeError('sensitive input')","return res.end('saved')"));
    await assert.rejects(cli('replay',broken),e=>/--node-app/.test(e.stderr));
    await assert.rejects(cli('replay',failed.id),e=>/기록/.test(e.stderr));
    assert.equal((await cli('replay',broken,'--node-app')).passed,true);
    console.log('PASS ccd CLI scenario, pause, replay, video, Node source diagnosis and retest');
  } catch(e) { console.error(e.stack,await page.locator('.preview-lab details').last().innerText({timeout:300}).catch(()=>''));throw e; } finally {
    await page.evaluate(async()=>{
      const scope={term:1,startedAt:100};
      const data=await previewRequest({...scope,op:'history'});
      for(const r of data.active) await previewRequest({...scope,op:'observe',action:'resume',id:r.id}).catch(()=>{});
    }).catch(()=>{});
    await pending?.catch(()=>{});
    await browser.close(); await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});}
})().catch(err=>{console.error(err.stack,err.stderr || '',err.stdout || '');process.exitCode=1;});
