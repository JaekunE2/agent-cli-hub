'use strict';
module.exports=async page=>{
  const data={calls:[],board:{displayName:'',url:''},drive:{connected:false,configured:false},uploads:[]};
  await page.route('**/mock-board*',r=>r.fulfill({contentType:'text/html',body:'<main>Fixture</main>'}));
  await page.route(/\/api\/remote(?:\/|$|\?)/,r=>r.fulfill({json:{options:{},ips:[],urls:[],local:7777,
    vpn:'off',port:8080,https:0,active:false,available:false}}));
  for(const key of ['chbook','drive'])await page.route('**/api/'+key+'/**',async r=>{
    const req=r.request(),url=new URL(req.url()),name=url.pathname.slice(5);
    data.calls.push(name);
    const send=json=>r.fulfill({json});
    if(name==='chbook/config'){
      if(req.method()==='POST'){
        const body=req.postDataJSON();
        if(data.fail)return send({ok:false,error:'mock'});
        data.board={...body,synced:!!body.url,launchUrl:body.url?url.origin+'/mock-board':''};
      }
      return send(data.board);
    }
    if(name==='chbook/activity')return send({options:{},issues:[],inbox:[]});
    if(name==='drive/status')return send(data.drive);
    if(name==='drive/disconnect'){
      data.drive.connected=false;
      return send({ok:true});
    }
    if(name==='drive/auth')return send({url:'https://accounts.google.com/mock-only'});
    if(name==='drive/upload'){
      data.uploads.push(req.postDataJSON());
      if(data.beforeReply)await data.beforeReply();
      if(data.unknown)return send({});
      return send(data.denied?{ok:false,code:'NOT_CONNECTED'}:{ok:true,name:'file.txt'});
    }
    return send({ok:false});
  });
  return data;
};
