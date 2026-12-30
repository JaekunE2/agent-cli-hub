use super::*;
#[test]
fn host_and_cli_boundaries(){
    for valid in ["hub@compute-1","gpu.example","server_2","a@[::1]"]{
        assert!(registry::validate::target(valid))
    }
    for bad in ["-Ffile","x@-oProxy","user@box;ls","a@b@c","host name","s\nname","local:123"]{
        assert!(!registry::validate::target(bad))
    }
    assert_eq!(ssh::quote("a'b"),"'a'\\''b'");
    for path in ["../folder","/group/../../cannot","-x","/x\n"]{assert!(!registry::validate::dir(path))}
    for id in ["local","Local","x:y","../a",""]{assert!(!registry::id(id))}
    let s=json!({"id":"runner","ssh":"hub@compute","port":2222});
    let args=ssh::args(&s,true).unwrap();
    assert!(args.contains(&"StrictHostKeyChecking=yes".into()));
    assert!(!args.iter().any(|x|x.contains("accept-new")));
}
#[cfg(windows)]
#[test]
fn user_credential_bound_to_destination(){
    let mut s=json!({"id":"worker","ssh":"fixture@example.invalid","port":22});
    let test=crate::auth::random().unwrap();
    credentials::save(&mut s,&test).unwrap();
    assert!(!s.to_string().contains(&test));
    assert!(credentials::read(&s).is_ok_and(|v|v==test));
    s["port"]=2222.into();
    assert!(credentials::read(&s).is_err());
}
#[test]
fn slurm_only_accepts_registered_nodes_and_reports_occupied_devices(){
    let s=json!({"id":"delta","slurm":{"partition":"gpu","nodes":["n01","n02","n03"],"gpuMB":{"T1":32000}}});
    let data="NODE=n01|gpu:T1:1|idle\nNODE=n02|gpu:T1:1|idle\nNODE=n03|gpu:T1:1|drain\nNODE=n04|gpu:T1:1|idle\nALLOC=n02|gpu:1";
    let devices=slurm::list(&s,data);
    assert_eq!(devices.len(),3);
    assert_eq!(devices[0]["usedMB"],0);
    assert_eq!(devices[1]["usedMB"],32000);
    assert!(!devices[2]["error"].is_null());
    assert!(slurm::wrap(&s,"n04","test").is_err());
    assert!(slurm::wrap(&s,"n01;bad","test").is_err());
    assert!(slurm::wrap(&s,"n01","test").unwrap().contains("-w n01"));
}
#[test]
fn paths_expand_home_without_evaluating_user_text(){
    assert_eq!(ssh::path("~/a$(cmd)"),"\"$HOME\"/'a$(cmd)'");
    assert_eq!(ssh::path("$HOME/a b"),"\"$HOME\"/'a b'");
    assert_eq!(ssh::path("/a b"),"'/a b'");
}
