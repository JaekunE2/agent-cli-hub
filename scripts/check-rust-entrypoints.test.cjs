'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path').posix;
const read=file=>fs.readFileSync(file,'utf8');
require('./native-setup-skill.test.cjs');
test('native launchers and release checks do not load retired JS',()=>{
  const retired=new Set(require('./retired-scripts.json'));
  for(const file of ['operator/AGENTS.md','start.bat','stop.bat','launch.vbs','desktop/src/backend/source.rs','desktop/src/service.rs','scripts/start-native.ps1','guidance/CLAUDE-block.md','guidance/shared-harness.md','skills/agent-cli-hub/SKILL.md'])
    a.doesNotMatch(read(file),/\b(?:ccd|server|ptyhost)\.js\b/,file);
  a.match(read('scripts/start-native.ps1'),/ccd\.exe" up/);
  const seen=new Set();
  function walk(file){
    if(seen.has(file))return;
    seen.add(file);
    for(const m of read(file).matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)|readFileSync\(\s*['"]((?:hub|ai-usage|research-harness)\/[^'"]+\.js)['"]/g)){
      const key=m[1]?path.join(path.dirname(file),m[1]):m[2];
      a(!retired.has(key)&&!retired.has(key+'.js'),file+' uses '+key);
      if(key.endsWith('.cjs')&&key!=='scripts/example.cjs')walk(key); // generated Git fixture
    }
  }
  const plan=read('scripts/package-desktop.ps1');
  for(const m of plan.matchAll(/(?:hub\/tests|scripts)\/[\w.-]+\.[cm]?js/g))walk(m[0]);
  for(const suite of ['launch','chat-send','relay-ui','chbook'])walk('scripts/check-native-'+suite+'.cjs');
});
test('browser conversion tools handle UTF-8, input limits and ZIP collisions',async()=>{
  const result=await require('../hub/node_modules/esbuild').build({
    entryPoints:['hub/office/browser-tools.mjs'],nodePaths:['hub/node_modules/.office-editors/node_modules'],
    write:false,bundle:true,format:'esm',minify:true
  });
  const {run}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
  const file=new File(['{"x": 1}'],'한글.json');
  a.equal(await (await run('json-min',[file])).blob.text(),'{"x":1}');
  await a.rejects(run('zip',[file,file]));
  await a.rejects(run('json-min',[{name:'big.json',size:8388609}]));
});
