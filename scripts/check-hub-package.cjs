'use strict';
// Verify a staged Windows build without starting a listener or contacting mail services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(process.argv[2],'payload');
const cwd = path.join(base,'hub');
require('./check-native-payload.cjs').requireClean(base);
for (const name of ['agent-cli-hub.exe','LICENSE','hub/public/index.html',
  'runtime/hub-server.exe','hub/i18n/en.json','research-harness/template/CLAUDE.md']) {
  assert.ok(fs.statSync(path.join(base,name)).size,name);
}
for (const name of ['.token','config.json','data','uploads','tests','server.log','error-mail.json','url.txt']) {
  assert.ok(!fs.existsSync(path.join(cwd,name)),name);
}
assert.ok(fs.statSync(path.join(base,'runtime/ptyhost.exe')).size);
assert.ok(fs.statSync(path.join(base,'runtime/ccd.exe')).size);
assert.ok(fs.statSync(path.join(base,'runtime/hub-import.exe')).size);
assert.ok(fs.statSync(path.join(base,'runtime/hub-server.exe')).size);
const {nativeImport,nativePolicies,nativeServer}=require('./package-inputs.cjs');
for(const file of [...nativeImport,...nativePolicies,...nativeServer])assert(!fs.existsSync(path.join(base,file)),file);
for(const file of ['terminal-stream-receipts.js','terminal-answer.js','terminal-preview.js','remote-rows.js','ptyhost.js','pty-gateway.js','usage-health.js','ui-layout.js','attention-seen.js','project-attention.js','schedule-attention.js',...require('./schedule-bindings.cjs').removed])assert(!fs.existsSync(path.join(cwd,file)),file);
assert.ok(fs.statSync(path.join(base,'runtime/research-hook.exe')).size);
assert.ok(fs.statSync(path.join(base,'runtime/verify-bib.exe')).size);
assert.ok(fs.statSync(path.join(base,'runtime/paper-review.exe')).size);
assert(!fs.existsSync(path.join(base,'research-harness/lib/reviewgate.js')));
assert(!fs.existsSync(path.join(base,'research-harness/lib/project.js')));
for(const f of ['gpt-review','venue-benchmark'])
  assert(!fs.existsSync(path.join(base,'research-harness/tools/'+f+'.js')));
assert(!fs.existsSync(path.join(base,'research-harness/tools/verify-bib.js')));
assert.match(fs.readFileSync(path.join(base,'research-harness/template/CLAUDE.md'),'utf8'),/runtime\/verify-bib\.exe/);
require('./research-template.cjs').verify(fs.readFileSync(path.join(base,'research-harness/template/.claude/settings.json'),'utf8'));
for(const f of ['common','session-start','stop','stop-failure'])
  assert(!fs.existsSync(path.join(base,'research-harness/hooks/'+f+'.js')),f);
for(const name of ['claude-limits','i18n','server'])
  assert(!fs.existsSync(path.join(base,'ai-usage',name+'.js')));
assert.ok(fs.statSync(path.join(base,'runtime/ai-usage.exe')).size);
for(const [file,lang] of [['index.html','ko'],['index.en.html','en']])
  assert(fs.readFileSync(path.join(base,'ai-usage/public',file),'utf8').includes('<html lang="'+lang+'">'));
const hashes=JSON.parse(fs.readFileSync(path.resolve(process.argv[2],'integrity.json'),'utf8'));
for(const [name,digest] of hashes){
  const bytes=fs.readFileSync(path.join(base,name));
  assert.deepEqual([...require('node:crypto').createHash('sha256').update(bytes).digest()],digest,name);
}
console.log('Verified native launcher, service files, language assets, research templates and integrity.');
