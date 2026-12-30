use super::*;
pub(super) struct Scope<'a>{
    roots:HashSet<u32>,
    children:&'a HashMap<u32,Vec<u32>>,
    prior:&'a Sample,
    seconds:f64,
    cores:usize,
    pub(super) next:HashMap<u32,Reading>
}
impl<'a> Scope<'a>{
    pub(super) fn new(map:&HashMap<&str,Vec<u32>>,children:&'a HashMap<u32,Vec<u32>>,
        prior:&'a Sample,at:Instant,cores:usize)->Self{
        let seconds=prior.at.map_or(0.,|stamp|at.saturating_duration_since(stamp).as_secs_f64());
        Self{roots:map.values().flatten().copied().collect(),children,prior,seconds,cores,next:HashMap::new()}
    }
    pub(super) fn group(&mut self,pids:&[u32],gpu:Option<&HashMap<u32,Option<u64>>>,net:Option<&network::Snapshot>,names:&HashMap<u32,String>)->V{
        let mut details=programs::Details::default();
        let (mut memory,mut users,mut connections,mut listeners)=(Some(0u64),0u32,0u32,0u32);
        let mut stack=pids.iter().map(|p|(*p,0)).collect::<Vec<_>>();
        let (mut cpu,mut ram,mut disk,mut rate,mut count)=(0.,0u64,0u64,0.,0);
        while let Some((pid,parent))=stack.pop(){
            if self.next.contains_key(&pid){continue}
            let Some(s)=windows::sample(pid).filter(|s|s.born>=parent)else{continue};
            if let Some(prev)=self.prior.readings.get(&pid).filter(|old|old.born==s.born&&self.seconds>0.){
                cpu+=s.cpu.saturating_sub(prev.cpu) as f64/(100_000.*self.seconds*self.cores as f64);
                rate+=s.disk.saturating_sub(prev.disk) as f64/self.seconds;
            }
            for id in self.children.get(&pid).into_iter().flatten(){
                if !self.roots.contains(id){stack.push((*id,s.born))}
            }
            if let Some(&mib)=gpu.and_then(|m|m.get(&pid)){
                users+=1;
                memory=memory.zip(mib).map(|(a,b)|a.saturating_add(b));
            }
            details.add(pid,s.ram,names,net);
            if let Some(&(open,waiting))=net.and_then(|m|m.counts.get(&pid)){
                connections+=open;
                listeners+=waiting;
            }
            ram+=s.ram;
            disk=disk.saturating_add(s.disk);
            count+=1;
            self.next.insert(pid,s);
        }
        let mut result=json!({"procCount":count,"ramBytes":ram,"diskBytes":disk,"cpuPct":cpu.min(100.),"diskBps":rate.round(),
            "gpuMemMb":gpu.and(memory),"gpuProcs":gpu.map(|_|users),
            "netEstablished":net.map(|_|connections),"netListenCount":net.map(|_|listeners)});
        details.attach(&mut result);
        result
    }
}
