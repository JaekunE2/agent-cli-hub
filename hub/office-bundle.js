'use strict';
const gzip=require('node:util').promisify(require('node:zlib').gzip);
const packed=new WeakMap();
module.exports = async function officeBundle(req,res) {
  const type=new URL(req.url||'/', 'http://localhost').searchParams.get('format');
  const kind=['docx','pptx','hwp','mmd','pdf','data','database','archive'].includes(type)?type:'sheet';
  try {
    const js=await require('./office/build.cjs')(kind);
    const headers={'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'private, no-cache','Vary':'Accept-Encoding'};
    const accepts=(req.headers?.['accept-encoding']||'').split(',').some(v=>/^gzip(?:\s*;\s*q=(?:1(?:\.0*)?|0\.\d*[1-9]\d*))?$/i.test(v.trim()));
    headers['X-Hub-Editor']=kind;
    headers['X-Hub-Office-Version']='2';
    let body=js;
    if(accepts){
      if(!packed.has(js))packed.set(js,gzip(js,{level:4}).catch(()=>{packed.delete(js);return null}));
      const data=await packed.get(js);
      if(data){body=data;headers['Content-Encoding']='gzip'}
    }
    res.writeHead(200,headers);
    res.end(body);
  } catch {
    res.writeHead(503);res.end();
  }
};
