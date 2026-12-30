pub(crate) const SETUP:&str=r#"
work=safe(x["work"])
if x.get("fresh"):
 if x["temporary"] or work.parent.name!="ccd-sync" or work.name!=x["id"]:raise ValueError()
 # A fresh ticket folder omits obsolete files without deleting another job's data.
 work.mkdir(parents=True,exist_ok=False)
elif x["temporary"]:
 if work.parent.name!=".ccd-transfer" or work.name!=x["id"]:raise ValueError()
 work.mkdir(parents=True,exist_ok=False)
 (work/".ccd-owner").write_text(x["id"])
else:work.mkdir(parents=True,exist_ok=True)
if x["upload"]:
 with tempfile.TemporaryFile() as z:
  shutil.copyfileobj(sys.stdin.buffer,z)
  with zipfile.ZipFile(z) as archive:
   for f in archive.infolist():
    dst=safe(str(work/f.filename))
    if work not in dst.parents or dst.name==".ccd-owner":raise ValueError()
    dst.parent.mkdir(parents=True,exist_ok=True)
    with archive.open(f) as src,dst.open("xb") as out:shutil.copyfileobj(src,out)
print(json.dumps(dict(ok=True,work=str(work))))
"#;
pub(crate) const CLEAN:&str=r#"
work=safe(x["work"])
owner=work/".ccd-owner"
if work.parent.name!=".ccd-transfer" or work.name!=x["id"] or owner.is_symlink() or owner.read_text()!=x["id"]:raise ValueError()
if not shutil.rmtree.avoids_symlink_attacks:raise ValueError()
shutil.rmtree(work)
print(json.dumps(dict(ok=True)))
"#;
