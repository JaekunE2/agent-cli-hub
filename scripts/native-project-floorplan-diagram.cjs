'use strict';
const a=require('node:assert/strict'),{createHash}=require('node:crypto');
module.exports=async({host,key,local,api,q,write})=>{
  const {artifact:{id}}=await local('/diagram'+q,{locale:'en'});
  const lookup=async(format,opts={},status=200)=>{
    const r=await host.api(api+'/diagram?'+new URLSearchParams({id,format,...opts,t:key}),{headers:{}});
    a.equal(r.status,status,format);return r;
  };
  const r=await lookup('html');
  const html=await r.text(),csp=r.headers.get('content-security-policy');
  a.match(csp,/sandbox allow-scripts/);
  const js=html.match(/<script>([\s\S]+?)<\/script>/)[1].replace(/\r\n/g,'\n');
  const hash=createHash('sha256').update(js).digest('base64');
  a(csp.includes("'sha256-"+hash+"'"));a.match(html,/Architecture overview/);
  a.doesNotMatch(html,/source only|mock-value/);
  const svg=await lookup('svg',{dl:1});
  a.match(svg.headers.get('content-disposition'),/attachment/);a.match(await svg.text(),/<svg/);
  const path='server/routes.js',node='node-'+createHash('sha256').update(path).digest('hex').slice(0,16);
  a(html.includes(node));write(path,'changed after snapshot');
  const source=await (await lookup('source',{node})).json();
  a.equal(source.path,path);a.match(source.lines.join(' '),/app.get/);
  a.doesNotMatch(source.lines.join(' '),/mock-value|changed after snapshot/);
  await lookup('source',{node:'../foo'},404);
  await lookup('source',{node:'node-0000000000000000'},404);
  await lookup('html',{id:'..'},404);
  if(process.argv.includes('--floorplan-ui'))await require('./native-project-floorplan-ui.cjs')({html,csp,node});
};
