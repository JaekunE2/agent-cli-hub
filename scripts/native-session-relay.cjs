'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({cwd,check})=>{
  const data={version:1,groups:[{id:'grp1',name:'one',note:'private-note',resources:[
    {hostId:'local',role:'workspace',path:'private-folder'}]}],assignments:{},groupOrders:{}};
  fs.writeFileSync(cwd+'/session-groups.json',JSON.stringify(data));
  const path='/api/session-groups',wiki=path+'/wiki?id=grp1';
  const view=await check('readonly','GET','/api/overview',200);
  a.equal(view.sessionGroups.groups[0].hasNote,true);
  a.ok(!JSON.stringify(view).includes('private-'));
  await check('readonly','GET',wiki,403);
  await check('readonly','POST',path,403,{id:'grp1',action:'delete'});
  await check('full','POST',path,403,{id:'grp1',action:'set-resources',resources:[]});
  const response=await check('full','POST',path,200,{id:'grp1',action:'rename',name:'new'});
  a.ok(!JSON.stringify(response).includes('private-'));
  a.equal(response.group.name,'new');
  const {pages}=await check('full','GET',wiki,200);
  a.equal(pages[0].body,'private-note');
  const save={action:'save',id:'home',updatedAt:0,body:'shared'};
  await check('readonly','POST',wiki,403,save);
  await check('full','POST',wiki,200,save);
  a.equal((await check('full','GET',wiki,200)).pages[0].body,'shared');
  const current=await check('full','GET','/api/overview',200);
  a.ok(!JSON.stringify(current).includes('private-folder'));
  a.equal((await check('full','GET','/api/overview?groups='+current.groupRevision,200)).sessionGroups,undefined);
  for(const role of ['readonly','full']){
    await check(role,'GET','/api/session/backup',403);
    await check(role,'POST','/api/session/backup',403,{action:'list'});
    await check(role,'POST','/api/recent/hide',403,{id:'test-session'});
  }
  await check('readonly','GET','/api/session/archive',403);
  await check('readonly','POST','/api/session/archive',403,{action:'bulk'});
  a.ok(Array.isArray((await check('full','GET','/api/session/archive',200)).sessions));
  console.log('PASS relay archive access scoped to full, backup and deletion local only');
  const fav={key:'sid:test-session',on:true};
  await check('readonly','POST','/api/favorites',403,fav);
  a.deepEqual((await check('full','POST','/api/favorites',200,fav)).favs,[fav.key]);
  console.log('PASS full relay group/wiki/pin access, revision and viewer privacy');
};
