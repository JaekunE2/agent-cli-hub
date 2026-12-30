pub(super) const READ:&str=r#"
work=safe(x["work"])
with tempfile.TemporaryFile() as target:
 with zipfile.ZipFile(target,"w") as out:
  for name in x["dirs"]:
   path=safe(str(work/name))
   if work not in path.parents:raise ValueError()
   for item in path.rglob("*") if path.is_dir() else [path]:
    f=safe(str(item))
    if f.is_dir():continue
    if not f.is_file() or f.stat().st_nlink!=1:raise ValueError()
    out.write(f,arcname=f.relative_to(work))
 target.seek(0);shutil.copyfileobj(target,sys.stdout.buffer)
"#;
