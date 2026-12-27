'use strict';
const crypto=require('node:crypto');
const gzip=require('node:util').promisify(require('node:zlib').gzip);
const packed=new WeakMap();
const etags=new WeakMap();
function etagOf(buf){
  let tag=etags.get(buf);
  if(!tag){tag='"'+crypto.createHash('sha1').update(buf).digest('base64url').slice(0,20)+'"';etags.set(buf,tag)}
  return tag;
}
function etagMatches(header,etag){
  if(!header||!etag)return false;
  const clean=s=>String(s).trim().replace(/^W\//i,'');
  const target=clean(etag);
  return String(header).split(',').some(p=>p.trim()==='*'||clean(p)===target);
}
module.exports = async function officeBundle(req,res) {
  const type=new URL(req.url||'/', 'http://localhost').searchParams.get('format');
  const kind=['docx','pptx','hwp','mmd','pdf','data','database','archive','convert'].includes(type)?type:'sheet';
  try {
    const js=await require('./office/build.cjs')(kind);
    const etag=etagOf(js);
    const headers={'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'private, no-cache','Vary':'Accept-Encoding','ETag':etag};
    const accepts=(req.headers?.['accept-encoding']||'').split(',').some(v=>/^gzip(?:\s*;\s*q=(?:1(?:\.0*)?|0\.\d*[1-9]\d*))?$/i.test(v.trim()));
    headers['X-Hub-Editor']=kind;
    headers['X-Hub-Office-Version']='2';
    if(etagMatches(req.headers?.['if-none-match'],etag)){
      res.writeHead(304,headers);
      return res.end();
    }
    let body=js;
    if(accepts){
      if(!packed.has(js))packed.set(js,gzip(js,{level:4}).catch(()=>{packed.delete(js);return null}));
      const data=await packed.get(js);
      if(data){body=data;headers['Content-Encoding']='gzip'}
    }
    headers['Content-Length']=body.length;
    res.writeHead(200,headers);
    res.end(body);
  } catch {
    res.writeHead(503);res.end();
  }
};
