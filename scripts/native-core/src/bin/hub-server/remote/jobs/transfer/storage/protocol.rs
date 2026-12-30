pub(super) const LIST:&str=r#"
p=safe(x["work"])
ls=[]
if p.is_dir():
 for f in p.iterdir():
  if not f.is_symlink() and not f.name.startswith("."):
   ls.append(f.name[:180])
  if len(ls)>=64:break
print(json.dumps(dict(ok=True,path=str(p),files=sorted(ls)),ensure_ascii=False))
"#;
pub(super) const COMPARE:&str=r#"
root=safe(x["work"])
needed=[]
for i,(n,size,mtime) in enumerate(x["entries"]):
 p=safe(str(root/n))
 if root not in p.parents:raise ValueError()
 if not p.exists():needed.append(i)
 elif p.is_file() and p.stat().st_mtime+2<mtime:needed.append(i)
print(json.dumps(dict(ok=True,needed=needed)))
"#;
pub(super) const PUSH:&str=r#"
root=safe(x["work"])
root.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryFile() as fh:
 shutil.copyfileobj(sys.stdin.buffer,fh)
 with zipfile.ZipFile(fh) as archive:
  sent=0
  for n,size,mtime in x["entries"]:
   p=safe(str(root/n))
   if root not in p.parents:raise ValueError()
   p.parent.mkdir(parents=True,exist_ok=True)
   with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as tmp:
    with archive.open(n) as src:shutil.copyfileobj(src,tmp)
   try:
    if os.stat(tmp.name).st_size!=size:raise ValueError()
    os.utime(tmp.name,(mtime,mtime))
    if p.exists():
     if not p.is_file() or p.stat().st_mtime+2>=mtime:continue
     backup=safe(str(root/".ccd-history"/x["id"]/n))
     backup.parent.mkdir(parents=True,exist_ok=True)
     os.link(p,backup);os.replace(tmp.name,p)
    else:os.link(tmp.name,p)
    sent+=1
   finally:
    if os.path.exists(tmp.name):os.unlink(tmp.name)
print(json.dumps(dict(ok=True,sent=sent)))
"#;
