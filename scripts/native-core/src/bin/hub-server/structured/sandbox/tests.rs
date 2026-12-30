use super::*;
#[derive(Default)]
struct Mock(Mutex<Vec<String>>);
impl Runtime for Mock{
    fn available(&self)->bool{true}
    fn list(&self)->Result<Vec<String>>{Ok(self.0.lock().unwrap().clone())}
    fn start(&self,id:&str,xml:&str)->Result<()>{
        assert!(profile::valid(id));
        assert!(xml.contains("<Networking>Disable</Networking>"));
        self.0.lock().unwrap().push(id.into());
        Ok(())
    }
    fn stop(&self,id:&str)->Result<()>{self.0.lock().unwrap().retain(|s|s!=id);Ok(())}
    fn connect(&self,id:&str)->Result<()>{assert_eq!(self.list()?[0],id);Ok(())}
    fn probe(&self,id:&str)->Result<u64>{self.connect(id)?;Ok(3)}
}
#[test]
fn profiles_are_managed_and_read_only(){
    let temp=tempfile::Builder::new().prefix("test & sandbox-").tempdir().unwrap();
    let path=temp.path().join("profiles.json");
    let rt=Mock::default();
    let chat=json!({"cwd":temp.path()});
    let call=|b:V|manager::run(&path,&rt,&chat,Some(&b),4096);
    let make=json!({"action":"create","name":"test","memoryMb":4096,"share":true});
    assert!(call(json!({"action":"create","name":"x","memoryMb":2047})).is_err());
    let out=call(make).unwrap();
    let id=&out["profiles"][0]["id"];
    let change=|action:&str|call(json!({"action":action,"profileId":id}));
    let body=change("download").unwrap();
    let xml=text(&body["xml"]);
    assert!(xml.contains("<ReadOnly>true</ReadOnly>") && xml.contains("&amp;"));
    let running=change("start").unwrap();
    assert_eq!(running["profiles"][0]["status"],"running");
    assert!(running["profiles"][0].get("vmId").is_none());
    assert!(change("start").is_err());
    assert!(change("stop").is_err());
    assert!(change("delete").is_err());
    change("connect").unwrap();
    change("connect-running").unwrap();
    assert_eq!(change("probe").unwrap()["probe"]["roundTripMs"],3);
    let confirmed=|action:&str|call(json!({"action":action,"profileId":id,"confirmed":true}));
    assert!(confirmed("delete").is_err());
    confirmed("stop").unwrap();
    call(json!({"action":"edit","profileId":id,"memoryMb":3072,"name":"new"})).unwrap();
    assert_eq!(confirmed("delete").unwrap()["profiles"],json!([]));
    rt.0.lock().unwrap().push(uuid().unwrap());
    assert_eq!(change("connect-running").unwrap_err(),UNMANAGED);
}
