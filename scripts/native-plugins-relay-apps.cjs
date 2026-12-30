'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const target='https://demo.example.invalid/app/';
exports.setup=cwd=>{
  const app=(id,port,remoteUrl=target)=>({id,url:'http://localhost:'+port+'/private',remoteUrl});
  const webApps=[app('demo',16010),app('local',16011,''),app('hub',7777),app('pty',7779),
    app('debug',9222),app('loop',16012,'https://127.0.0.1/'),app('credential',16013,target+'?secret=x'),
    app('bad',16014,'http://untrusted.example.invalid'),app('url',16015,'https://a.example.invalid:3001')];
  fs.writeFileSync(cwd+'/config.json',JSON.stringify({webApps,mobileWeb:false}));
};
exports.check=async get=>{
  const list='/api/webapps';
  const valid=await get(list,{},'GET','full');
  a.equal(valid.status,200);
  const {apps}=JSON.parse(valid.body);
  a.deepEqual(apps.map(x=>x.id),['demo']);
  a.equal(apps[0].remoteUrl,target);
  a.equal(apps[0].sourcePort,16010);
  a.doesNotMatch(valid.body.toString(),/localhost|127\.0\.0\.1|private|\.token/);
  for(const role of ['readonly','unknown'])a.ok((await get(list,{},'GET',role)).status>=400);
  for(const path of ['/api/webapps/demo/view/','/local-proxy/16010/relay-session/','/local-proxy/7779/relay-session/'])
    a.ok((await get(path,{},'GET','full')).status>=400);
  await require('./native-plugins-app-urls.cjs')(apps);
  console.log('PASS native full-only registered HTTPS app, no local proxy, isolated browser previews');
};
