use super::*;
pub struct Job{
    pub root:PathBuf,pub pdf:PathBuf,pub bench:bool,pub dry:bool,pub round:Option<u64>,
    pub pages:usize,pub runs:usize,pub count:usize,pub limit:usize,pub hub:V
}
impl Job{
    pub fn parse()->Result<Self,Error>{
        let bin=env::current_exe()?;
        let base=bin.parent().and_then(Path::parent).ok_or("missing runtime directory")?;
        let hub=crate::research_location::config(&base.join("hub"))?;
        let config=crate::research_location::config(&crate::research_location::directory(&base.join("hub"))?)?;
        let c=&config["review"];
        let mut args=env::args().skip(1);
        let bench=match args.next().as_deref(){
            Some("review")=>false,Some("benchmark")=>true,
            _=>return Err("usage: paper-review review|benchmark [project] [--pdf file] [--round N] [--pages N | --runs N] [--dry]".into())
        };
        let (mut root,mut pdf,mut round,mut pages,mut dry)=(None,"research/paper/main.pdf".to_string(),None,16,false);
        let mut runs=c["benchmark_runs"].as_u64().unwrap_or(2) as usize;
        while let Some(opt)=args.next(){
            let mut value=||args.next().ok_or("missing argument");
            match opt.as_str(){
                "--dry"=>dry=true,
                "--round"=>round=Some(value()?.parse()?),
                "--pdf"=>pdf=value()?,
                "--pages" if !bench=>pages=value()?.parse()?,
                "--runs" if bench=>runs=value()?.parse()?,
                s if !s.starts_with('-')&&root.is_none()=>root=Some(opt),
                _=>return Err("invalid argument".into())
            }
        }
        let count=c["benchmark_papers"].as_u64().unwrap_or(5) as usize;
        let limit=c["benchmark_max_rank"].as_u64().unwrap_or(3) as usize;
        if runs==0||!(1..=25).contains(&count)||round==Some(0){return Err("invalid review parameters".into())}
        let root=env::current_dir()?.join(root.unwrap_or_default()).canonicalize()?;
        let pdf=root.join(pdf);
        if !pdf.is_file(){return Err(format!("PDF not found: {}",pdf.display()).into())}
        Ok(Self{root,pdf,bench,dry,round,pages,runs,count,limit,hub})
    }
    pub fn venue(&self)->String{
        for f in ["venue/VENUE.md","research/venue/VENUE.md"]{
            if let Ok(s)=fs::read_to_string(self.root.join(f)){
                return format!("\n\n--- Venue notes ---\n{}\n",s.chars().take(if self.bench{4000}else{6000}).collect::<String>())
            }
        }
        "\n\n--- Venue: unknown (judge against general top-venue standards) ---\n".into()
    }
}
