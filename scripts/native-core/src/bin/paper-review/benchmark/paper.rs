use super::*;
use regex::Regex;
const EXTRACT:&str=r#"import sys
try:
    import pymupdf as fitz
except ImportError:
    import fitz
d=fitz.open(sys.argv[1])
sys.stdout.buffer.write("\n".join(p.get_text() for p in d).encode("utf-8"))"#;
fn redact(raw:&str)->String{
    let start=Regex::new(r"(?im)^\s*(abstract|a b s t r a c t)\b").unwrap().find(raw)
        .filter(|m|raw[..m.start()].chars().count()<6000).map_or(0,|m|m.start());
    let s=&raw[start..];
    let end=Regex::new(r"(?im)^\s*(references|bibliography|참고\s*문헌)\s*$").unwrap()
        .find_iter(s).filter(|m|m.start()>s.len()/2).last().map_or(s.len(),|m|m.start());
    let hide=Regex::new(r"(?i)published as|accepted (at|to|for)|proceedings of|in submission|under review|preprint|copyright|©|arxiv:\s*\d|https?://|@[\w-]+\.\w+|equal contribution|corresponding author|anonymous author").unwrap();
    let body=s[..end].lines().filter(|l|!hide.is_match(l)).collect::<Vec<_>>().join("\n");
    let mut text:String=body.trim().chars().take(40000).collect();
    if text.len()<body.trim().len(){text+="\n[... truncated ...]"}
    text
}
pub fn load(job:&Job,pdf:&Path)->Result<Vec<(String,String)>,Error>{
    let venue=job.root.join("research/venue");
    if !venue.join("ACCEPTED.md").is_file(){return Err("missing research/venue/ACCEPTED.md".into())}
    let mut accepted=Vec::new();
    for f in fs::read_dir(venue.join("accepted"))?{
        let f=f?;
        if f.file_type()?.is_file()&&f.path().extension().is_some_and(|e|e.eq_ignore_ascii_case("pdf")){
            accepted.push(f.path());
        }
    }
    if accepted.len()<job.count{return Err(format!("need {} accepted PDFs",job.count).into())}
    accepted.sort();
    let mut papers=vec![];
    for (i,file) in std::iter::once(pdf).chain(accepted.iter().take(job.count).map(|f|f.as_path())).enumerate(){
        let result=python(job).arg(EXTRACT).arg(file).output()?;
        if !result.status.success(){return Err("text extraction failed".into())}
        let text=redact(std::str::from_utf8(&result.stdout)?);
        if text.is_empty(){return Err("no paper text".into())}
        let id=if i==0{"OURS".into()}else{file.file_name().unwrap().to_string_lossy().into_owned()};
        papers.push((id,text));
    }
    Ok(papers)
}
