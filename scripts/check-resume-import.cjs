'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {entry,transfer}=require('./native-import-fixture.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-restore-'));
const [src,dst,other]=['old','new','other'].map(name=>path.join(dir,name));
const fav=path.join(src,'favorites.json');
try{
  for(const folder of [src,dst,other])fs.mkdirSync(folder);
  fs.mkdirSync(path.join(src,'data'));
  fs.writeFileSync(path.join(src,'data/ui-prefs.json'),'{"theme":"matrix","matrixRain":"soft"}');
  fs.writeFileSync(fav,'["sid:original"]');
  // Interrupt the legacy writer to verify cross-version recovery without killing a process.
  const child=require('node:child_process').spawnSync(process.execPath,['-e',`
    const fs=require('node:fs'),link=fs.linkSync;
    fs.linkSync=(...args)=>{link(...args);process.exit(64)};
    require(process.argv[1])(process.argv[2],process.argv[3]);
  `,entry,src,dst],{windowsHide:true,timeout:15000});
  assert.equal(child.status,64);
  const config=path.join(dst,'config.json');
  assert.ok(fs.existsSync(config));
  assert.throws(()=>transfer(other,dst),{code:'USED'});
  const staged=path.join(dst,'.import-pending','favorites.json');
  const original=fs.readFileSync(staged);
  fs.writeFileSync(staged,'["sid:tampered"]');
  assert.throws(()=>transfer(src,dst),{code:'USED'});
  assert.ok(!fs.existsSync(path.join(dst,'favorites.json')));
  fs.writeFileSync(staged,original);
  fs.writeFileSync(fav,'["sid:changed"]');
  fs.writeFileSync(path.join(src,'data/ui-prefs.json'),'{"theme":"black"}');
  transfer(src,dst);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dst,'data/ui-prefs.json'))).theme,'matrix');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dst,'favorites.json'))),['sid:original']);
  assert.equal(fs.existsSync(path.join(dst,'.import-pending')),false);
  assert.throws(()=>transfer(src,dst),{code:'USED'});
  assert.deepEqual(JSON.parse(fs.readFileSync(config)),{resumeFavorites:false});
  console.log('Interrupted import recovery passed');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
