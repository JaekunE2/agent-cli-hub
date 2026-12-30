'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const vendor=require('./browser-vendor.cjs');
const sources=require('./browser-vendor.json');

test('each dependency in Rust routes has a packaged browser asset',()=>{
  const code=fs.readFileSync('scripts/native-core/src/bin/hub-server/web/files.rs','utf8');
  const routes=[...code.matchAll(/"\/([^"/]+)"\s*=>\s*"([^"]+\/[^"]+)"/g)];
  a.deepEqual(Object.fromEntries(routes.map(m=>[m[1],m[2]])),sources);
  for(const name of Object.keys(sources))a(vendor.allowed('hub/vendor/'+name));
  for(const invalid of ['server.js','../app.js','office/invalid.js','office/../server.js'])
    a(!vendor.allowed('hub/vendor/'+invalid));
});

test('Office assets must match their content hash',()=>{
  const crypto=require('node:crypto');
  const digest=crypto.createHash('sha256').update(fs.readFileSync('scripts/native-core/src/bin/hub-server/web/routes.txt')).digest('hex');
  for(const ext of ['.js','.js.gz']){
    const name='hub/vendor/office/'+digest+ext;
    a(vendor.allowed(name));
    vendor.verify('scripts/native-core/src/bin/hub-server/web/routes.txt',name);
    a.throws(()=>vendor.verify('scripts/native-core/src/bin/hub-server/web/routes.txt',name.replace(digest,'0'.repeat(64))),/Invalid Office/);
  }
});
