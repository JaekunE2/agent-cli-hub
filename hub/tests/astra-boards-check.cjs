'use strict';
exports.audit=()=>{
  const issues=new Set();
  const sizes='#view,#bar:has([data-schedule-create]),.pj-leader header,.pj-board,.pj-task,.pj-row,.pj-title,.pj-row-head,.schedule-card,.schedule-actions,.schedule-toolbar,.calwrap,.cal-top,.cgrid,.crow';
  for(const el of document.querySelectorAll(sizes)){
    if(el.offsetWidth&&el.scrollWidth>el.clientWidth+1)issues.add((el.id||el.className)+' overflow');
  }
  const min=matchMedia('(pointer:coarse)').matches?40:24;
  const targets=min===40?'#view :is(button,select,summary),#bar [data-schedule-create]':'.pj-task button,.pj-row button,.pj-lane-col,.schedule-actions button,.schedule-toolbar button,.cw-bar button,.cal-date .cnum';
  for(const el of document.querySelectorAll(targets)){
    if(el.getClientRects().length&&Math.min(el.offsetWidth,el.offsetHeight)<min)
      issues.add((el.className||el.tagName)+' <'+min);
  }
  return [...issues];
};
exports.exercise=async(p,mode,width)=>{
  const mobile=width===390;
  if(mode==='calendar')return require('./astra-boards-calendar.cjs')(p,mobile);
  if(mode==='schedules')return require('./astra-boards-schedule.cjs')(p,mobile);
  return require('./astra-boards-project.cjs')(p,mode,mobile);
};
