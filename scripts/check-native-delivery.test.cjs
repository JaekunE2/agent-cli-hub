'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const test=require('node:test'),{spawnSync}=require('node:child_process');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
test('migration totals match package inputs and leave the release check closed while work remains',()=>{
  const root=path.resolve(__dirname,'..');
  const run=args=>spawnSync(process.execPath,['scripts/native-cutover.cjs',...args],{cwd:root,encoding:'utf8'});
  const stats=run(['--counts']);
  a.equal(stats.status,0,stats.stderr);
  const {total,ported,pending,areas,blockers}=JSON.parse(stats.stdout);
  a.equal(total,ported+pending);
  a.equal(Object.values(areas).reduce((sum,n)=>sum+n,0),pending);
  const gate=run([]);
  a.equal(gate.status,pending||blockers.length?1:0);
  for(const reason of blockers)a(gate.stderr.includes(reason));
});
test('the build does not deliver Node, JS bytecode, an addon or embedded scripts',()=>{
  const plan=read('package-desktop.ps1');
  a.match(plan,/native-cutover\.cjs[\s\S]*package-inputs\.cjs[\s\S]*pack-hub\.cjs/);
  a.doesNotMatch(plan,/runtime[\\/](node\.exe|hub-native\.node)|scripts[\\/]bytecode|Get-Command node\.exe|HUB_UI_DIR/);
  a.doesNotMatch(read('pack-hub.cjs'),/compile-hub|esbuild|uiScript|\.jsc/);
  a.doesNotMatch(read('native-core/build.rs'),/include_str!|assets\.rs/);
  a.match(read('installer/compile.ps1'),/native-cutover\.cjs[\s\S]*check-native-payload\.cjs/);
});
test('integrity list requires native services and rejects stray runtime files before signing',t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'delivery-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const put=name=>{
    const p=path.join(dir,'payload',name);
    fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,'mock');
  };
  const check=()=>spawnSync(process.execPath,[path.join(__dirname,'release-manifest.cjs'),dir],
    {encoding:'utf8',windowsHide:true});
  for(const name of [...require('./package-extras.json'),...require('./browser-vendor.cjs').names,'hub/vendor/office/v2.json','ai-usage/public/index.html','ai-usage/public/index.en.html','hub/public/index.html',
    ...['ai-usage','ptyhost','paper-review','research-hook','verify-bib','hub-import'].map(n=>'runtime/'+n+'.exe')])put(name);
  a.match(check().stderr,/Missing required file runtime\/hub-server\.exe/);
  put('runtime/hub-server.exe');
  a.match(check().stderr,/Missing required file runtime\/ccd\.exe/);
  put('runtime/ccd.exe');
  a.equal(check().status,0);
  const list=JSON.parse(fs.readFileSync(path.join(dir,'integrity.json')));
  a.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'payload/integrity.json'))),list);
  a.equal(list.length,12+require('./package-extras.json').length+require('./browser-vendor.cjs').names.length);
  a.ok(list.every(([name,digest])=>!name.includes('node')&&digest.length===32));
  put('runtime/NODE.EXE');
  a.match(check().stderr,/Unexpected runtime/);
});
test('web, app and relay checks only use staged UI and service binaries at release',t=>{
  const plan=read('package-desktop.ps1');
  a.match(plan,/--release --staged \$base\.FullName surfaces window chbook git-view[\s\S]*installer\/compile/);
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ui-source-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const put=file=>{
    const target=path.join(dir,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,'test input');
  };
  for(const name of ['agent-cli-hub.exe','runtime/hub-server.exe','runtime/ptyhost.exe',
    'hub/public/index.html','hub/public/manifest.json','hub/public/icon-192.png'])put(name);
  const {staged}=require('./native-check-assets.cjs');
  const input=staged(dir),out=path.join(dir,'example');
  a.equal(input.bin,path.join(dir,'runtime'));
  a.throws(()=>input.ui(out),/icon-512/);
  put('hub/public/icon-512.png');
  input.ui(out);
  a.equal(fs.readFileSync(path.join(out,'public/index.html'),'utf8'),'test input');
  a(!fs.existsSync(path.join(out,'public/app.js')));
  put('hub/public/hidden.mjs');
  a.throws(()=>staged(dir),/Unexpected runtime/);
});
