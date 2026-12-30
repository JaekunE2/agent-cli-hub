'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
const pending = require('./native-cutover.cjs')();
if(pending.length)throw Error('Rust conversion pending: '+pending.join(', '));
const out = path.resolve(process.argv[2], 'payload');
const files = require('./package-inputs.cjs').inputs();
// Only ship committed harness defaults. Local machine settings stay outside the package.
for (const file of ['research-harness/config.json','research-harness/template/.claude/settings.json',
  'research-harness/template/CLAUDE.md']) {
  const dest = path.join(out,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  const content=execFileSync('git',['show','HEAD:'+file]);
  const {nativeHooks,verify}=require('./research-template.cjs');
  if(file.endsWith('/CLAUDE.md')){
    const manual=nativeHooks(content.toString());
    if(!manual.includes('/runtime/verify-bib.exe')||!manual.includes('/runtime/paper-review.exe" review')||
       !manual.includes('/runtime/paper-review.exe" benchmark')||/(verify-bib|gpt-review|venue-benchmark)\.js/.test(manual))
      throw Error('Check research manual verifier command');
    fs.writeFileSync(dest,manual);
  }else fs.writeFileSync(dest,file.endsWith('/settings.json')?verify(nativeHooks(content.toString())):content);
}
const {script,browserScript}=require('./package-inputs.cjs');
for (const file of files) {
  const isBrowser=browserScript.test(file);
  if (script.test(file)&&!isBrowser) throw Error('Unconverted package input '+file);
  if (!isBrowser&&!/^(LICENSE|hub\/(i18n\/en.json|consolehelper.py|app-store-unzip.py|sandbox-desktop-guest.ps1|sandbox-desktop-input.cs|watch-server-exit.ps1))$/.test(file)
      && !/^(hub\/(public|office|plugins|adapters|convert-kit)|ai-usage|research-harness)\/.+\.(css|html|woff2|png|svg|txt|ps1|py|json)$/.test(file)) continue;
  if (/\/(?:config|settings|error-mail)\.json$/.test(file)) continue;
  if (/^hub\/convert-kit\/(build|package|engines)\.ps1$/.test(file)) continue;
  if(/(?:^|\/)(?:\.env[^/]*|\.token|\.git|accounts\.json|memos\.json|org-emails\.json|agy-quota\.json)(?:\/|$)/i.test(file))
    throw Error('Private package input '+file);
  if(!fs.lstatSync(file).isFile()||path.relative(process.cwd(),fs.realpathSync.native(file)).replaceAll('\\','/')!==file)
    throw Error('Unsafe package input '+file);
  const dest = path.join(out,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(file,dest);
  if(file==='ai-usage/public/index.html'){
    const en=require('./usage-translate.cjs').translateHtml(fs.readFileSync(file,'utf8'));
    fs.writeFileSync(path.join(path.dirname(dest),'index.en.html'),en);
  }
}

require('./browser-vendor.cjs').stage(out).catch(e=>{console.error(e);process.exitCode=1});
