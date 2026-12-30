'use strict';
const a=require('node:assert/strict');
module.exports=async({host,req,cal})=>{
  const local=async()=>(await (await host.api('calendar')).json()).items;
  const task={title:'모바일 추가',tags:['next'],date:'2027-01-12'};
  await req(cal+'/task/add',task);
  await req(cal+'/task/add',task,409);
  a.equal((await local()).find(t=>t.title===task.title).tags[0],'next');
  const event={title:'작업 일정',date:'2027-01-11',time:'09:30',end:'10:00'};
  const set=event=>req(cal+'/event',{event});
  const {event:created}=await set(event);
  a((await local()).some(e=>e.id===created.id&&e.kind==='event'));
  for(const patch of [{date:'2027-02-29'},{end:'08:30'},{time:''},{endDate:'2027-01-13'}]){
    await req(cal+'/event',{event:{...created,...patch}},400);
  }
  a.equal((await local()).find(e=>e.id===created.id).end,'10:00');
  await set({...created,end:'10:15'});
  a.equal((await local()).find(e=>e.id===created.id).end,'10:15');
  await req(cal+'/event/delete',{id:created.id});
  a(!(await local()).some(e=>e.id===created.id));
};
