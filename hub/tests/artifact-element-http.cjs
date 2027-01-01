'use strict';
const a=require('node:assert/strict'),crypto=require('node:crypto');
module.exports=async(server,sid,file,data)=>{
  const base='artifact-file?'+new URLSearchParams({session:sid,path:file});
  for(const tail of ['','&dl=1&hub_menu=1','&hub_menu=0']){
    const r=await server.api(base+tail);a.equal(r.status,200);
    a.doesNotMatch(r.headers.get('content-security-policy'),/allow-scripts/);
    a.equal(await r.text(),data);
  }
  const r=await server.api(base+'&hub_menu=1');
  a.equal(r.status,200);
  const html=await r.text(),policy=r.headers.get('content-security-policy');
  a.equal(+r.headers.get('content-length'),Buffer.byteLength(html));
  a.ok(html.startsWith(data));
  const js=html.match(/<script data-hub-review-element>([\s\S]+)<\/script>$/)?.[1];
  a.ok(js?.includes('hub-review-element-request'));
  a.match(policy,/^sandbox allow-scripts; default-src 'none'/);
  a.doesNotMatch(policy,/allow-same-origin|allow-forms|allow-popups/);
  const expected=crypto.createHash('sha256').update(js).digest('base64');
  a.equal(policy.split('script-src ')[1],"'sha256-"+expected+"'");
};
module.exports.checkHistory=async(server,q,w)=>{
  const list=await (await server.api('artifact-reviews?'+q)).json();
  const item=list.items.find(it=>it.comment?.includes('여백 조정 '+w));
  a.ok(item);
  a.equal(item.state,'pending');
  a.equal(item.region.selector,'#save');
  const view=await server.api('artifact-reviews?'+q+'&version=before&focus=1&id='+item.id);
  a.equal(view.status,200);
  a.doesNotMatch(view.headers.get('content-security-policy'),/allow-scripts/);
  const body=await view.text();
  a.match(body,/#save\{outline:/);a.doesNotMatch(body,/data-hub-review-element/);
};
