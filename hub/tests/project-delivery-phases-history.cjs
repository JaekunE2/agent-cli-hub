'use strict';
module.exports=(a,snapshots,run,item)=>{
  const phases=['waiting','delivered','confirmed','received'];
  const lengths=[1,1,2,3,3,4,4,4,4];
  a.deepEqual(snapshots.map(rows=>rows?.map(r=>r.phase)),lengths.map(n=>phases.slice(0,n)),
    'handoff before each prerequisite, queued, bound, stale answer, reviewed and reloaded');
  for(const [i,n] of lengths.entries()){
    const events=snapshots[i];
    a.deepEqual(events,snapshots.at(-1).slice(0,n));
    for(const [j,e] of events.entries()){
      a.deepEqual(Object.keys(e).sort(),['at','phase']);
      a.ok(Number.isSafeInteger(e.at)&&e.at>0&&(!j||e.at>=events[j-1].at));
    }
  }
  const [waiting,delivered,confirmed,received]=snapshots.at(-1);
  a.equal(item.startedAt,run.startedAt);
  a.ok(waiting.at<=run.startedAt&&delivered.at>=run.startedAt);
  a.ok(confirmed.at<=run.endedAt&&received.at>=run.endedAt);
  a.ok(received.at<=Date.now());
};
