'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync:exec}=require('node:child_process');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hook 한글 '));
const harness=path.join(root,'research-harness'),r=path.join(root,'research'),state=path.join(r,'state.json');
const exe=path.join(root,'runtime','research-hook.exe');
try{
  for(const dir of ['runtime','research/reviews','research/paper','research-harness/lib','research-harness/hooks'])
    fs.mkdirSync(path.join(root,dir),{recursive:true});
  fs.copyFileSync(process.argv[2]||'dist/native-target/release/research-hook.exe',exe);
  for(const file of ['lib/reviewgate.js',...['common','stop','session-start','stop-failure'].map(n=>'hooks/'+n+'.js')])
    fs.copyFileSync('research-harness/'+file,path.join(harness,file));
  fs.writeFileSync(path.join(harness,'config.json'),exec('git',['show','HEAD:research-harness/config.json']));
  fs.writeFileSync(path.join(r,'INBOX.md'),'## today (unread)\ntext (unread)');
  fs.writeFileSync(path.join(r,'JOURNAL.md'),Array.from({length:32},(_,i)=>i).join('\n'));
  const settings=exec('git',['show','HEAD:research-harness/template/.claude/settings.json'],{encoding:'utf8'});
  const {verify,nativeHooks}=require('./research-template.cjs');
  const m={exports:{}};
  process.dlopen(m,path.resolve(process.argv[3]||'dist/native-target/release/hub_core.dll'));
  const core=m.exports;
  const projects=require('./check-research-project.cjs')(core,root,harness,settings);
  const vars={NODE:'C:/node.exe',HARNESS_FWD:harness.replaceAll('\\','/')};
  for(const template of [settings,verify(nativeHooks(settings))]){
    const actual=projects.renderTemplate(template,vars);
    assert.equal(actual,verify(nativeHooks(settings)).replaceAll('{{HARNESS_FWD}}',vars.HARNESS_FWD));
  }
  const manual=exec('git',['show','HEAD:research-harness/template/CLAUDE.md'],{encoding:'utf8'});
  for(const text of [manual,nativeHooks(manual)]){
    const rendered=projects.renderTemplate(text,vars);
    assert(!/(verify-bib|gpt-review|venue-benchmark)\.js/.test(rendered));
    for(const mode of ['review','benchmark'])
      assert(rendered.includes('"'+vars.HARNESS_FWD+'/../runtime/paper-review.exe" '+mode+' .'));
    assert(rendered.includes('"'+vars.HARNESS_FWD+'/../runtime/verify-bib.exe" research/lit/refs.bib'));
  }
  for(const goal of ['P9_review','P10_submission','P3_literature',''])
    assert.equal(core.reviewApplies(goal),require('../research-harness/lib/reviewgate').applies({config:{goal}}));
  const base={project:'테스트',phase:'P1',status:'running',director_session_id:'x',workers:[{id:'a',term:'t:2'}]};
  function compare(mode,extra={},input={},role=''){
    const results=[false,true].map(native=>{
      fs.writeFileSync(state,'\uFEFF'+JSON.stringify({...base,...extra}));
      const out=exec(native?exe:process.execPath,[native?mode:path.join(harness,'hooks',mode+'.js')],{
        cwd:r,input:JSON.stringify({cwd:r,session_id:'x',...input}),encoding:'utf8',env:{...process.env,RESEARCH_ROLE:role}});
      const s=JSON.parse(fs.readFileSync(state,'utf8').replace(/^\uFEFF/,''));
      if(s.autopilot){s.autopilot.turns=s.autopilot.turns.length;delete s.autopilot.lastContinueAt;}
      if(s.review_gate){for(const key of ['passed_at','checked_at'])if(s.review_gate[key])s.review_gate[key]=true}
      if(s.wake_at)s.wake_at=Math.round((Date.parse(s.wake_at)-Date.now())/60000);
      return {s,out:out.startsWith('{')&&s.phase==='P9_review'?JSON.parse(out).decision:out};
    });
    const expected=JSON.parse(JSON.stringify(results[0]).replaceAll('gpt-review.js','paper-review.exe review')
      .replaceAll('venue-benchmark.js','paper-review.exe benchmark'));
    assert.deepEqual(results[1],expected,mode);
    const gate=results[1].s.review_gate;
    if(gate){
      const dashboard=JSON.parse(core.reviewSummary(root,harness));
      for(const key of ['passed','rounds','recommendation','bench','reasons'])
        assert.deepEqual(dashboard[key],gate[key],key);
    }
    return results[1].s;
  }
  fs.writeFileSync(state,JSON.stringify({...base,phase:'P9_review'}));
  const remote=path.join(root,'기존 설정');
  fs.mkdirSync(remote);
  fs.writeFileSync(path.join(remote,'config.json'),JSON.stringify({review:{benchmark_papers:17}}));
  const response=JSON.parse(exec(exe,['stop'],{cwd:r,
    input:JSON.stringify({cwd:r,session_id:'x'}),encoding:'utf8',
    env:{...process.env,CCD_HARNESS:remote,RESEARCH_ROLE:''}}));
  assert(response.reason.includes('17편'));
  assert(response.reason.includes(path.join(root,'runtime','paper-review.exe')+'" review .'));
  assert(!response.reason.includes(remote));
  require('./research-hook-cases.cjs')(compare,r);
  console.log('PASS custom research configuration keeps the installed review command');
}finally{fs.rmSync(root,{recursive:true,force:true})}
