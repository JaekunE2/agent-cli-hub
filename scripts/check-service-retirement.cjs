'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const retire=require('./installer/retire.cjs');
const base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'retire-service-'));
const plan=()=>retire(base,{uiScript:()=>false}).filter(x=>x.startsWith('Push '));
const target=path.join(base,'runtime');
try{
  fs.mkdirSync(target);
  assert.deepEqual(plan(),[]);
  for(const f of ['ptyhost.exe','ai-usage.exe','hub-native.node'])fs.writeFileSync(path.join(target,f),'');
  const {nativeImport,nativeServer}=require('./package-inputs.cjs');
  assert(!plan().some(x=>nativeImport.some(f=>x.includes('|'+f+'"'))));
  fs.writeFileSync(path.join(target,'hub-import.exe'),'');
  const commands=plan();
  const files=commands.map(x=>x.split('|')[1].slice(0,-1));
  assert.deepEqual(files.sort(),['ai-usage/claude-limits.js','ai-usage/i18n.js','ai-usage/server.js',
    'hub/terminal-stream-receipts.js','hub/terminal-answer.js','hub/terminal-preview.js','hub/remote-rows.js','hub/attention-seen.js','hub/project-attention.js','hub/pty-gateway.js','hub/ptyhost.js','hub/schedule-attention.js','hub/ui-layout.js','hub/usage-health.js',
    ...nativeImport,...require('./package-inputs.cjs').nativePolicies,
    ...require('./schedule-bindings.cjs').removed.map(f=>'hub/'+f)].sort());
  for(const f of ['research-hook.exe','paper-review.exe','verify-bib.exe'])fs.writeFileSync(path.join(target,f),'');
  const header=['retire.h','retire-research.h','retire-hub.h'].map(f=>fs.readFileSync('scripts/installer/'+f,'utf8')).join('\n');
  files.push(...plan().map(x=>x.split('|')[1].slice(0,-1)).filter(f=>f.startsWith('research-harness/')));
  assert.equal(new Set(files).size,49);
  fs.unlinkSync(path.join(target,'hub-native.node'));
  fs.writeFileSync(path.join(target,'hub-server.exe'),'fixture');
  fs.unlinkSync(path.join(target,'ptyhost.exe'));
  assert(!plan().some(x=>nativeServer.some(f=>x.includes('|'+f+'"'))));
  fs.writeFileSync(path.join(target,'ptyhost.exe'),'fixture');
  assert(!plan().some(x=>x.includes('|hub/ccd-')||x.includes('|hub/ccd.js"')||x.includes('|hub/codex-accounts.js"')||x.includes('|hub/hud-brief.js"')||x.includes('|hub/hud-days.js"')||x.includes('|hub/lib-localjob.js"')||x.includes('/cli.js"')||x.includes('/convert-kit/catalog.js"')));
  fs.writeFileSync(path.join(target,'ccd.exe'),'fixture');
  files.push(...nativeServer);
  const native=retire(base).filter(x=>x.startsWith('Push ')).map(x=>x.split('|')[1].slice(0,-1));
  assert.deepEqual(native.filter(x=>x.includes('/')).sort(),files.slice().sort());
  assert.deepEqual(native.filter(x=>!x.includes('/')),fs.readFileSync('scripts/installer/legacy-ui.sha256','utf8').trim()
    .split(/\r?\n/).map(row=>row.split('|')[1]));
  for(const f of files){
    assert(header.includes('L"'+f+'"'));
    const dest=path.join(base,f);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,'');
    assert(!plan().some(x=>x.includes('|'+f+'"')));
  }
  assert.deepEqual(plan(),[]);
  console.log('Legacy service replacement and retention checks passed');
}finally{
  fs.rmSync(base,{recursive:true,force:true});
}
