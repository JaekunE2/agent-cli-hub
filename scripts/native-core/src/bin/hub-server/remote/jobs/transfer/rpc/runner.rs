pub(crate) const START:&str=r#"
import subprocess
sl=x.get("slurm")
work=safe(x["work"]) if not sl else home
if not work.is_dir():raise ValueError()
job=safe(str(job))
job.mkdir(parents=True,exist_ok=False)
env=os.environ.copy()
if not sl:env["CUDA_VISIBLE_DEVICES"]=str(x["gpu"])
env.update(CCD_GPU_TICKET=x["id"],PYTHONUNBUFFERED="1")
if x.get("venv"):
 d=expand(x["venv"]);env.update(VIRTUAL_ENV=d,PATH=d+"/bin:"+env.get("PATH",""))
def arg(v):
 if v.startswith("-") and "=" in v:
  a,b=v.split("=",1);return a+"="+expand(b)
 return expand(v)
cmd=[arg(a) for a in x["cmd"]]
if sl:
 cmd=["srun","-p",sl["partition"],"-w",sl["node"],"--gres=gpu:1","-c",str(sl["cpus"]),"--mem="+str(sl["mem"])+"M","-J","ccd-"+x["id"],"--chdir",x["work"],*cmd]
# The independent supervisor records the real process status even if SSH disconnects.
supervisor="""import sys,subprocess,os
try: n=subprocess.call(sys.argv[2:])
except OSError: n=127
with open(sys.argv[1]+".tmp","x") as f:f.write(str(n))
os.replace(sys.argv[1]+".tmp",sys.argv[1])
"""
with (job/"output").open("xb") as out:
 p=subprocess.Popen([sys.executable,"-I","-B","-c",supervisor,str(job/"exit"),*cmd],cwd=work,env=env,start_new_session=True,stdin=subprocess.DEVNULL,stdout=out,stderr=out)
(job/"pid").write_text(str(p.pid))
print(json.dumps(dict(ok=True,pid=p.pid)))
"#;
pub(crate) const POLL:&str=r#"
import base64
job=safe(str(job))
pid=int(safe(str(job/"pid")).read_text())
if x.get("pid") and x["pid"]!=pid:raise ValueError()
ex=safe(str(job/"exit"))
code=int(ex.read_text()) if ex.exists() else None
pos=x["offset"]
with safe(str(job/"output")).open("rb") as f:
 f.seek(pos)
 data=f.read(24576)
 more=bool(f.read(1))
print(json.dumps(dict(ok=True,pid=pid,exitCode=code,offset=pos+len(data),chunk=base64.b64encode(data).decode(),more=more)))
"#;
