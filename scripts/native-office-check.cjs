'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {folder,formats,hash}=require('./native-office-assets.cjs');
module.exports=async({host,key,cwd,get})=>{
  const url='/office-editor.js?format=';
  const local=(kind,headers={})=>fetch('http://127.0.0.1:'+host.port+url+kind,
    {headers:{'x-token':key,'accept-encoding':'gzip',...headers}});
  a.equal((await local('sheet')).status,503);
  const from=path.resolve('hub',fs.existsSync('hub/vendor/office/v2.json')?'vendor/office':folder);
  const dest=path.join(cwd,fs.existsSync(path.join(cwd,'vendor'))?'vendor/office':folder);
  const index=JSON.parse(fs.readFileSync(path.join(from,'v2.json')));
  fs.mkdirSync(dest,{recursive:true});
  fs.copyFileSync(path.join(from,'v2.json'),path.join(dest,'v2.json'));
  for(const kind of formats){
    const record=index[kind];
    for(const name of [record.gzip+'.js.gz',...(kind==='sheet'||kind==='wiki-pdf'?[record.raw+'.js']:[])]){
      a.match(name,/^[a-f0-9]{64}\.js(?:\.gz)?$/);
      fs.copyFileSync(path.join(from,name),path.join(dest,name),fs.constants.COPYFILE_EXCL);
    }
    const r=await local(kind);
    a.equal(r.status,200,kind);
    a.equal(r.headers.get('x-hub-editor'),kind);
    a.equal(r.headers.get('x-hub-office-version'),'2');
    a.equal(r.headers.get('content-encoding'),'gzip');
    a.equal(hash(Buffer.from(await r.arrayBuffer())),record.raw);
    const tag=r.headers.get('etag');
    a.equal((await local(kind,{'if-none-match':'"old", '+tag.slice(2)})).status,304);
  }
  const invalid=await local('..%2Fsecret',{'accept-encoding':'gzip;q=0'});
  a.equal(invalid.headers.get('content-encoding'),null);
  a.equal(hash(Buffer.from(await invalid.arrayBuffer())),index.sheet.raw);
  const relayed=await get(url+'wiki-pdf',{'Accept-Encoding':'gzip'});
  a.equal(relayed.status,200);
  a.equal(relayed.headers['x-hub-editor'],'wiki-pdf');
  a.equal(hash(require('node:zlib').gunzipSync(relayed.body)),index['wiki-pdf'].raw);
  a.equal((await get(url+'wiki-pdf',{'If-None-Match':relayed.headers.etag})).status,304);
  fs.writeFileSync(path.join(dest,index.pdf.gzip+'.js.gz'),'invalid');
  a.equal((await local('pdf')).status,503);
  console.log('PASS 11 office assets, digest, ETag, gzip, relay, fallback and corruption');
};
