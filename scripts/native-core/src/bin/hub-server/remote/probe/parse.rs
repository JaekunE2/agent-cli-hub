use super::*;
pub(super) const SCRIPT:&str=r##"
printf 'OS=%s\n' "$(uname -s)"
printf 'USER=%s\n' "$(whoami 2>/dev/null || true)"
printf 'HOME=%s\n' "$HOME"
for bin in claude codex tmux node npm;do printf 'BIN_%s=%s\n' "$bin" "$(command -v "$bin" 2>/dev/null)";done
free -m 2>/dev/null|awk '/^Mem:/{print "TOTAL="$2;print "AVAIL="$7}'
tmux ls -F "#{session_name}" 2>/dev/null|head -n 20|sed 's/^/TMUX=/'
ps -eo pid=,comm=,pcpu=,pmem= 2>/dev/null | awk '$2 ~ /^(claude|codex|python|python3|node|uvicorn|torchrun)$/ { printf "PROC=%s|%s|%s|%s\n",$1,$2,$3,$4 }' | head -n 12 || true
nvidia-smi --query-gpu=index,name,memory.total,memory.used,utilization.gpu,temperature.gpu --format=csv,noheader,nounits 2>/dev/null|head -n 32|sed 's/^/GPU=/'
"##;
pub(super) fn result(s:&V,out:&str)->V{
    let mut cli=json!({});
    let (mut os,mut user,mut home,mut total,mut avail)=("","","",0,0);
    let mut tmux=Vec::new();
    let mut processes=vec![];
    let mut gpus=vec![];
    let id=text(&s["id"]);
    for line in out.lines(){
        let Some((key,v))=line.split_once('=')else{continue};
        if v.len()>512||v.contains(char::is_control){continue}
        match key{
            "OS"=>os=v,
            "USER"=>user=v,
            "HOME"=>home=v,
            "TOTAL"=>total=v.parse::<u64>().unwrap_or(0),
            "AVAIL"=>avail=v.parse::<u64>().unwrap_or(0),
            "TMUX" if tmux.len()<20&&v.starts_with("hub-")=>tmux.push(v),
            "BIN_claude"|"BIN_codex"|"BIN_tmux"|"BIN_node"|"BIN_npm"=>cli[&key[4..]]=v.into(),
            "PROC" if processes.len()<12=>{
                let values=v.split('|').collect::<Vec<_>>();
                let [pid,comm,cpu,mem]=values.as_slice()else{continue};
                let comm=comm.trim();
                if let Ok(pid)=pid.trim().parse::<u64>(){
                    if !comm.is_empty()&&comm.is_ascii()&&!comm.bytes().any(|b|b.is_ascii_control()){
                        let num=|x:&str|x.trim().parse::<f64>().ok().filter(|n|n.is_finite()).unwrap_or(0.0);
                        processes.push(json!({"pid":pid,"comm":comm,"cpu":num(cpu),"mem":num(mem)}));
                    }
                }
            }
            "GPU" if gpus.len()<32=>{
                let values=v.split(',').map(str::trim).collect::<Vec<_>>();
                let [i,name,tot,used,util,temp]=values.as_slice()else{continue};
                if let (Ok(i),Ok(n),Ok(u))=(i.parse::<u32>(),tot.parse::<u64>(),used.parse::<u64>()){
                    if n!=0&&u<=n&&n<1<<32&&!gpus.iter().any(|g:&V|g["index"]==i){
                        gpus.push(json!({"host":id,"index":i,"key":format!("{id}:{i}"),"name":name,
                            "totalMB":n,"usedMB":u,"util":util.parse::<u32>().ok(),"tempC":temp.parse::<i32>().ok(),"procs":[]}))
                    }
                }
            }
            _=>{}
        }
    }
    if s["slurm"].is_object(){gpus=slurm::list(s,out)}
    json!({"ok":!os.is_empty(),"id":id,"name":s["name"],"os":os,"user":user,"home":home,"clis":cli,"tmuxSessions":tmux,
        "ram":(total>0).then(||json!({"totalMB":total,"availMB":avail})),"processes":processes,"gpus":gpus,
        "probedAt":crate::usage::millis()})
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn script_emits_expected_keys(){
        for needle in ["OS=","USER=","HOME=","BIN_","TOTAL=","AVAIL=","TMUX=","PROC=","GPU="]{
            assert!(SCRIPT.contains(needle),"{needle}");
        }
    }
    #[test]
    fn parses_probe_fields_skips_invalid_and_caps_processes(){
        let s=json!({"id":"node1","name":"Node 1"});
        let out=concat!(
            "OS=Linux\n",
            "USER=alice\n",
            "USER=bad\u{0007}user\n",
            "HOME=/home/alice\n",
            "HOME=/bad\u{001b}home\n",
            "BIN_claude=/usr/local/bin/claude\n",
            "BIN_codex=/usr/local/bin/codex\n",
            "BIN_tmux=/usr/bin/tmux\n",
            "BIN_node=/usr/bin/node\n",
            "BIN_npm=/usr/bin/npm\n",
            "TOTAL=65536\n",
            "AVAIL=40960\n",
            "TMUX=hub-claude-abcdef012345\n",
            "TMUX=other-session\n",
            "PROC=101|claude|12.5|1.2\n",
            "PROC=102|python3|NaN|inf\n",
            "PROC=bad|node|1.0|2.0\n",
            "PROC=103||1.0|2.0\n",
            "PROC=104|한글|1.0|2.0\n",
            "PROC=105|node\u{0007}|1.0|2.0\n",
            "PROC=106|node|1.0\n",
            "PROC=107|node|1.0|2.0|extra\n",
            "MALFORMED_LINE\n",
            "GPU=0, RTX 4090, 24564, 1024, 15, 52\n",
        );
        let r=result(&s,out);
        assert_eq!(r["ok"],true);
        assert_eq!(r["id"],"node1");
        assert_eq!(r["name"],"Node 1");
        assert_eq!(r["os"],"Linux");
        assert_eq!(r["user"],"alice");
        assert_eq!(r["home"],"/home/alice");
        assert_eq!(r["clis"]["claude"],"/usr/local/bin/claude");
        assert_eq!(r["clis"]["codex"],"/usr/local/bin/codex");
        assert_eq!(r["clis"]["tmux"],"/usr/bin/tmux");
        assert_eq!(r["clis"]["node"],"/usr/bin/node");
        assert_eq!(r["clis"]["npm"],"/usr/bin/npm");
        assert_eq!(r["ram"],json!({"totalMB":65536,"availMB":40960}));
        assert_eq!(r["tmuxSessions"],json!(["hub-claude-abcdef012345"]));
        assert_eq!(r["processes"].as_array().unwrap().len(),2);
        assert_eq!(r["processes"][0],json!({"pid":101,"comm":"claude","cpu":12.5,"mem":1.2}));
        assert_eq!(r["processes"][1],json!({"pid":102,"comm":"python3","cpu":0.0,"mem":0.0}));
        assert_eq!(r["gpus"].as_array().unwrap().len(),1);
        assert_eq!(r["gpus"][0]["key"],"node1:0");
        assert_eq!(r["gpus"][0]["name"],"RTX 4090");
        assert!(r["probedAt"].is_number());

        let many=(1..=15).map(|i|format!("PROC={i}|python3|1.0|0.5")).collect::<Vec<_>>().join("\n");
        let capped=result(&s,&format!("OS=Linux\n{many}\n"));
        assert_eq!(capped["processes"].as_array().unwrap().len(),12);
    }
}
