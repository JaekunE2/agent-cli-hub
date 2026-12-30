use super::*;
mod discover;
pub(crate) use discover::debug;
const PROBE:&str=r#"import sys,json,paramiko
x=json.loads(sys.stdin.buffer.readline(262144))
with paramiko.SSHClient() as c:
 c.load_system_host_keys()
 c.set_missing_host_key_policy(paramiko.RejectPolicy())
 c.connect(x["host"],port=x["port"],username=x["user"],password=x["password"],look_for_keys=False,allow_agent=False,timeout=8,auth_timeout=8,banner_timeout=8)
 ch=c.get_transport().open_session(timeout=8)
 ch.settimeout(x["timeout"])
 ch.set_combine_stderr(not x["binary"])
 ch.exec_command(x["command"])
 while True:
  b=sys.stdin.buffer.read(65536)
  if not b:break
  ch.sendall(b)
 ch.shutdown_write()
 n=0
 while True:
  b=ch.recv(8192)
  if not b:break
  n+=len(b)
  if not x["binary"] and n>65536:sys.exit(1)
  sys.stdout.buffer.write(b)
 sys.exit(ch.recv_exit_status())"#;
pub(super) fn execute(s:&V,script:&str,timeout:u64)->Result<String>{
    let (cmd,input)=command(s,script,timeout,false)?;
    run::capture(cmd,Some(input),timeout)
}
pub(super) fn command(s:&V,script:&str,timeout:u64,binary:bool)->Result<(Command,Vec<u8>)>{
    let mut cmd=Command::new(discover::python()?);
    cmd.args(["-I","-B","-c",PROBE]);
    let ssh=text(&s["ssh"]);
    let (user,host)=ssh.split_once('@').map_or((None,ssh),|(u,h)|(Some(u),h));
    let mut pass=credentials::read(s)?;
    let payload=json!({"host":host.trim_matches(['[',']']),"port":s["port"].as_u64().unwrap_or(22),
        "user":user,"command":script,"password":pass,"timeout":timeout,"binary":binary});
    pass.clear();
    let mut input=serde_json::to_vec(&payload).map_err(|_|IO)?;
    input.push(b'\n');
    Ok((cmd,input))
}
