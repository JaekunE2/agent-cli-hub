fn describe(d:&Doc,i:usize,index:usize,label:String)->Control{
    let tag=d.tag(i);
    let ty=match tag{
        "SELECT" if d.attr(i,"multiple").is_some()=>"select-multiple",
        "SELECT"=>"select-one","TEXTAREA"=>"textarea","BUTTON"=>d.attr(i,"type").unwrap_or("submit"),
        "INPUT"=>d.attr(i,"type").unwrap_or("text"),_=>tag
    };
    let id=d.attr(i,"id").filter(|s|!s.is_empty());
    let related=(0..d.count).find(|&k|d.tag(k)=="LABEL"&&
        ((id.is_some()&&d.attr(k,"for")==id)||under(d,i,k)));
    let title=if let Some(a)=d.attr(i,"aria-label"){a.into()}
        else if let Some(k)=related{words(d,k,true)}
        else if !label.is_empty(){label}else{d.attr(i,"placeholder").unwrap_or("").into()};
    let mut details=json!({"index":index,"type":ty,"label":title.chars().take(90).collect::<String>()});
    if d.attr(i,"disabled").is_some(){details["disabled"]=json!(true)}
    if tag=="TEXTAREA"||d.attr(i,"readonly").is_some(){
        details["value"]=json!(d.value(i).chars().take(600).collect::<String>());
    }
    let mut options=vec![];
    if tag=="SELECT"{
        options=inside(d,i).filter(|&k|d.tag(k)=="OPTION").take(1000)
            .map(|k|d.attr(k,"value").map(str::to_owned).unwrap_or_else(||words(d,k,false))).collect();
        details["options"]=json!(options.iter().take(50).collect::<Vec<_>>());
    }
    Control{node:d.id(i),details,options}
}
