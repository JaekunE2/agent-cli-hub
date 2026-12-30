'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.resolve(process.argv[2],'payload');
const exe=path.resolve(root,'../Agent-CLI-Hub-Setup.exe');
const zip=path.join(process.env.ProgramFiles,'7-Zip','7z.exe');
const digest=()=>require('node:crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const before=digest();
require('./check-native-payload.cjs').requireClean(root);
const checkIcon=require('./installer/check-icon.cjs');
checkIcon(exe);
checkIcon(path.join(root,'agent-cli-hub.exe'));
const expected=new Set();
function visit(dir){
  for(const d of fs.readdirSync(dir,{withFileTypes:true})){
    const f=path.join(dir,d.name);
    const name=path.relative(root,f).replaceAll('\\','/');
    if(!name.startsWith('research-harness/')&&/^(node-pty.*|.*\.(map|log|pdb)|\.token|\.env.*|error-mail\.json|\.git)$/i.test(d.name))continue;
    assert(!d.isSymbolicLink(),'Unexpected link');
    if(d.isDirectory())visit(f);
    else expected.add(name);
  }
}
visit(root);
const list=cp.execFileSync(zip,['l','-slt','-ba','-sccUTF-8',exe],{encoding:'utf8',maxBuffer:32<<20});
const entries=list.split(/\r?\n/).filter(x=>x.startsWith('Path = ')).map(x=>x.slice(7).replaceAll('\\','/'));
const setup=['$PLUGINSDIR/HubUI.dll','$PLUGINSDIR/nsDialogs.dll','$PLUGINSDIR/System.dll','Uninstall.exe'];
for(const entry of setup)assert.equal(entries.filter(n=>n===entry).length,1,'Missing or duplicate setup entry: '+entry);
const skin=cp.execFileSync(zip,['x','-so','-bd',exe,'$PLUGINSDIR\\HubUI.dll']);
assert(skin.equals(fs.readFileSync(path.join(root,'../HubUI.dll'))),'Setup UI mismatch');
const names=entries.filter(n=>!setup.includes(n));
for(const name of names){
  assert(!/(^|\/)(\.token|\.env.*|error-mail\.json|.*\.(map|pdb|log))$/i.test(name),'Forbidden file');
  assert(expected.delete(name),'Unexpected or duplicate entry: '+name);
}
assert.equal(expected.size,0,'Installer omitted staged files');
for(const f of ['agent-cli-hub.exe','runtime/hub-server.exe','runtime/ptyhost.exe','runtime/hub-import.exe','runtime/ccd.exe'])
  assert(names.includes(f),'Missing native entry '+f);
const child=cp.spawn(zip,['x','-so','-bd',...setup.map(n=>'-x!'+n.replaceAll('/','\\')),exe],{stdio:['ignore','pipe','inherit'],windowsHide:true});
let i=0,pos=0,file=Buffer.alloc(0);
function advance(){
  while(pos===file.length&&i<names.length){
    file=fs.readFileSync(path.join(root,names[i++]));
    pos=0;
  }
}
child.stdout.on('data',chunk=>{
  for(let offset=0;offset<chunk.length;){
    advance();
    const n=Math.min(file.length-pos,chunk.length-offset);
    assert(n&&file.subarray(pos,pos+n).equals(chunk.subarray(offset,offset+n)),
      'Installer content mismatch at '+names[i-1]);
    pos+=n;
    offset+=n;
  }
});
child.on('close',code=>{
  assert.equal(code,0,'7-Zip extraction failed');
  advance();
  assert(i===names.length&&pos===file.length,'Truncated installer payload');
  assert.equal(digest(),before,'Installer changed during verification');
  fs.writeFileSync(exe+'.sha256',before+'  '+path.basename(exe)+'\n');
  console.log('Verified installer payload files:',i);
  const base=path.resolve(root,'..');
  const manifestPath=path.join(base,'update-manifest.json');
  if(fs.existsSync(manifestPath)){
    const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
    assert(manifest&&typeof manifest==='object','Invalid update-manifest.json');
    assert(typeof manifest.version==='string'&&manifest.version.trim().length>0,'Missing manifest version');
    assert(Number.isInteger(manifest.fileCount)&&Array.isArray(manifest.entries),'Invalid manifest entries');
    assert.equal(manifest.entries.length,manifest.fileCount,'Manifest fileCount mismatch');
    for(const entry of manifest.entries){
      assert(entry&&typeof entry==='object','Invalid manifest entry');
      const rel=entry.path;
      const hash=entry.sha256;
      assert(typeof rel==='string'&&rel.length>0&&!path.isAbsolute(rel)&&!rel.split(/[\\/]/).includes('..'),'Invalid manifest entry path: '+rel);
      assert(typeof hash==='string'&&/^[0-9a-f]{64}$/i.test(hash),'Invalid manifest entry sha256: '+rel);
      const target=path.join(root,rel);
      assert(fs.existsSync(target),'Manifest entry missing from payload: '+rel);
      const actual=require('node:crypto').createHash('sha256').update(fs.readFileSync(target)).digest('hex');
      assert.equal(actual.toLowerCase(),hash.toLowerCase(),'Manifest entry digest mismatch: '+rel);
    }
    if(manifest.archive){
      assert.equal(path.basename(manifest.archive),manifest.archive,'Invalid manifest archive name');
      assert(typeof manifest.archiveSha256==='string'&&/^[0-9a-f]{64}$/i.test(manifest.archiveSha256),'Invalid manifest archiveSha256');
      const archivePath=path.join(base,manifest.archive);
      assert(fs.existsSync(archivePath),'Update archive missing: '+manifest.archive);
      const archiveHash=require('node:crypto').createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex');
      assert.equal(archiveHash.toLowerCase(),manifest.archiveSha256.toLowerCase(),'Update archive SHA-256 mismatch');
      const sidecar=archivePath+'.sha256';
      if(fs.existsSync(sidecar)){
        const recorded=fs.readFileSync(sidecar,'utf8').trim().split(/\s+/)[0];
        assert.equal(recorded.toLowerCase(),archiveHash.toLowerCase(),'Update archive .sha256 sidecar mismatch');
      }
      console.log('Verified update archive:',manifest.archive,'entries:',manifest.fileCount);
    }
  }
});
