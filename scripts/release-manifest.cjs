'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const args=process.argv.slice(2);
const base=path.resolve(args[0]),root=path.join(base,'payload');
const updateManifestFlag=args.indexOf('--update-manifest');
const onlyUpdateManifest=args.includes('--only-update-manifest');
const archiveArg=updateManifestFlag>=0&&args[updateManifestFlag+1]&&!args[updateManifestFlag+1].startsWith('--')
  ?path.resolve(args[updateManifestFlag+1]):null;
require('./check-native-payload.cjs').requireClean(root,onlyUpdateManifest?undefined:{beforeLauncher:true});
const files=[];
function visit(dir){
  for(const d of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,d.name),name=path.relative(root,file).replaceAll('\\','/');
    if(d.isSymbolicLink())throw Error('Unexpected linked file: '+name);
    if(d.isDirectory()){visit(file);continue;}
    // The launcher embeds the startup manifest. The separate update manifest covers the entire ZIP.
    if(!onlyUpdateManifest){
      if(!/\.(?:js|js\.gz|exe|ps1|py|cs|html?|css|svg|wasm|json|woff2|png)$/i.test(name))continue;
      if(name==='integrity.json'||name==='agent-cli-hub.exe'||/\/(?:config|settings|error-mail|package-lock)\.json$/i.test(name))continue;
    }
    const digest=crypto.createHash('sha256').update(fs.readFileSync(file)).digest();
    files.push([name,Array.from(digest)]);
  }
}
visit(root);
for(const core of [...require('./package-extras.json'),...require('./browser-vendor.cjs').names,'hub/vendor/office/v2.json','runtime/ai-usage.exe','ai-usage/public/index.html','ai-usage/public/index.en.html',
  'runtime/ptyhost.exe','runtime/research-hook.exe','runtime/verify-bib.exe','runtime/paper-review.exe','runtime/hub-server.exe','runtime/hub-import.exe','runtime/ccd.exe','hub/public/index.html']){
  if(!files.some(([name])=>name===core))throw Error('Missing required file '+core);
}
if(!onlyUpdateManifest){
  fs.writeFileSync(path.join(base,'integrity.json'),JSON.stringify(files));
  fs.copyFileSync(path.join(base,'integrity.json'),path.join(root,'integrity.json'),fs.constants.COPYFILE_EXCL);
  console.log('Startup integrity checks:',files.length);
}
if(updateManifestFlag>=0){
  const repoRoot=path.resolve(__dirname,'..');
  let version='';
  try{
    const conf=JSON.parse(fs.readFileSync(path.join(repoRoot,'desktop','tauri.conf.json'),'utf8').replace(/^\uFEFF/,''));
    if(typeof conf.version==='string'&&conf.version.trim())version=conf.version.trim();
  }catch{}
  if(!version){
    try{
      version=fs.readFileSync(path.join(repoRoot,'VERSION'),'utf8').replace(/^\uFEFF/,'').trim().replace(/^[vV]/,'');
    }catch{}
  }
  const manifest={
    version:version||'0.0.0',
    generatedAt:new Date().toISOString(),
    fileCount:files.length,
    entries:files.map(([name,digest])=>({path:name,sha256:Buffer.from(digest).toString('hex')})),
  };
  if(archiveArg&&fs.existsSync(archiveArg)){
    const buf=fs.readFileSync(archiveArg);
    manifest.archive=path.basename(archiveArg);
    manifest.archiveSha256=crypto.createHash('sha256').update(buf).digest('hex');
  }
  fs.writeFileSync(path.join(base,'update-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log('Update manifest written:',manifest.version,'files:',manifest.fileCount);
}
