'use strict';
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
let current;

// Keep the upstream source self-contained. Serve the image independently for the Hub.
function split(text) {
  const marker = "const SHEET = 'data:image/webp;base64,";
  const start = text.indexOf(marker);
  if (start<0) return null;
  const end = text.indexOf("';",start+marker.length);
  if (end<0) return null;
  const bytes=Buffer.from(text.slice(start+marker.length,end),'base64');
  if (bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WEBP') return null;
  const id=createHash('sha256').update(bytes).digest('hex').slice(0,24);
  const script=text.slice(0,start)+
    `const SHEET = new URL('hub-toggle.webp?h=${id}',document.currentScript?.src || location.href).href`+
    text.slice(end+1);
  current={bytes,id};
  return script;
}

async function serve(url,req,res) {
  if (!current) {
    const text=await fs.promises.readFile(path.join(__dirname,'public','sakuga-core.js'),'utf8').catch(()=>'');
    split(text);
  }
  const data=current;
  if (!data || data.id!==url.searchParams.get('h')) {
    res.writeHead(404,{'cache-control':'no-store'});
    return res.end();
  }
  res.writeHead(200,{
    'content-type':'image/webp',
    'content-length':data.bytes.length,
    'cache-control':'public, max-age=31536000, immutable',
    'x-content-type-options':'nosniff'
  });
  res.end(req.method==='HEAD'?undefined:data.bytes);
}
module.exports={split,serve};
