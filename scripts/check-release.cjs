'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(process.argv[2],'payload');
require('./check-native-payload.cjs').requireClean(base);
function check(folder){
  for(const ent of fs.readdirSync(folder,{withFileTypes:true})){
    if(ent.name==='node_modules')continue;
    const file=path.join(folder,ent.name);
    const rel=path.relative(base,file).replaceAll('\\','/');
    if(ent.isDirectory()){check(file);continue;}
    assert.ok(!/\.(map|pdb|rs|ts|tsx)$|^hub\/convert-kit\/.*\.ps1$|(^|\/)(\.env.*|\.token|error-mail\.json)$/i.test(rel),rel);
    if(!/\.(exe|py|ps1|cs)$/i.test(rel))continue;
    const body=fs.readFileSync(file);
    for(const root of [process.cwd(),process.env.USERPROFILE].filter(Boolean)){
      for(const name of [root,root.replaceAll('\\','/'),root.replaceAll('\\','\\\\')]){
        for(const enc of ['utf8','utf16le'])assert.equal(body.includes(Buffer.from(name,enc)),false,'Build path in '+rel);
      }
    }
  }
}
check(base);
console.log('Verified native distribution paths and source exclusions.');
