'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.resolve('dist/vault-import-'));
const src=path.join(root,'old','hub'),vault=path.join(root,'old','vault');
const exe=path.resolve('dist/native-target/local/hub-import.exe');
try{
  fs.mkdirSync(src,{recursive:true});
  fs.mkdirSync(path.join(vault,'skills'),{recursive:true});
  fs.writeFileSync(path.join(vault,'manifest.json'),'{}');
  for(const name of ['local','custom','existing']){
    const cwd=path.join(root,name,'hub');
    fs.mkdirSync(cwd,{recursive:true});
    if(name==='existing')fs.mkdirSync(path.join(root,name,'vault'));
    fs.writeFileSync(path.join(src,'config.json'),JSON.stringify({mobileWeb:true,vaultDir:name==='custom'?'elsewhere':''}));
    const res=require('node:child_process').spawnSync(exe,['--local',src],{cwd,windowsHide:true});
    assert.equal(res.status,0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(cwd,'config.json'))).vaultDir,name==='local'?vault:undefined);
  }
  console.log('PASS local vault selection and exclusions');
}finally{fs.rmSync(root,{recursive:true,force:true})}
