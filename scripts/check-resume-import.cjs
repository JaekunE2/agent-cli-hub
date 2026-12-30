'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {transfer}=require('./native-import-fixture.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-restore-'));
const [src,dst,other]=['old','new','other'].map(name=>path.join(dir,name));
const fav=path.join(src,'favorites.json');
try{
  for(const folder of [src,dst,other])fs.mkdirSync(folder);
  fs.mkdirSync(path.join(src,'data'));
  fs.writeFileSync(path.join(src,'data/ui-prefs.json'),'{"theme":"matrix","matrixRain":"soft"}');
  fs.writeFileSync(fav,'["sid:original"]');
  // Model the legacy commit boundary after linking only config.json.
  const pending=path.join(dst,'.import-pending');
  fs.mkdirSync(pending);
  const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
  const files={};
  for(const [name,bytes] of Object.entries({
    'config.json':'{"resumeFavorites":false}',
    'ui-prefs.json':fs.readFileSync(path.join(src,'data/ui-prefs.json')),
    'favorites.json':fs.readFileSync(fav)
  })){
    fs.writeFileSync(path.join(pending,name),bytes);
    files[name]=hash(bytes);
  }
  fs.writeFileSync(path.join(pending,'manifest'),JSON.stringify({key:hash(src),files}));
  fs.linkSync(path.join(pending,'config.json'),path.join(dst,'config.json'));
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
