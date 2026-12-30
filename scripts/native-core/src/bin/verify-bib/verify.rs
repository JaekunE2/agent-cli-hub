use super::*;
use input::{similarity,Entry};
use net::*;
mod search;

fn strip(d:&str)->&str{
    d.strip_prefix("https://doi.org/").or_else(||d.strip_prefix("http://doi.org/")).unwrap_or(d)
}
async fn resolve(e:&Entry,client:&impl Source)->V{
    let title=e.field("title");
    let doi=strip(e.field("doi"));
    let mut failed=false;
    if !doi.is_empty(){
        let data=client.get(endpoint(CROSS,doi,&[])).await;
        failed|=data.is_err();
        if let Some(t)=data.unwrap_or_default()["message"]["title"][0].as_str().filter(|t|!t.is_empty()){
            return json!({"ok":similarity(t,title)>=0.6,"via":"crossref-doi","found":t})
        }
    }
    let id=e.arxiv();
    if !id.is_empty(){
        let data=client.get(endpoint(ARXIV,"",&[("id_list",id)])).await;
        failed|=data.is_err();
        let article=data.unwrap_or_default();
        if let Some(t)=article["title"].as_str(){
            return json!({"ok":similarity(t,title)>=0.6,"via":"arxiv","found":t,"abstract":article["abstract"]})
        }
    }
    let mut r=if title.is_empty(){
        json!({"ok":false,"via":"none","found":null,"note":"no resolvable doi/eprint/title"})
    }else{search::find(title,client,&mut failed).await};
    if failed&&r["ok"]!=true{r["note"]=json!("lookup unavailable")}
    r
}
pub async fn check(e:&Entry,client:&impl Source)->V{
    let mut r=resolve(e,client).await;
    r["key"]=json!(e.entry_key);
    let t=e.field("title");
    if !t.is_empty(){r["title"]=json!(t)}
    let doi=if e.field("doi").is_empty(){r["doi"].as_str().unwrap_or("")}else{strip(e.field("doi"))};
    if r["ok"]==true&&!doi.is_empty()&&r["abstract"].as_str().unwrap_or("").is_empty(){
        let url=endpoint(SCHOLAR,&format!("DOI:{doi}"),&[("fields","abstract")]);
        let s=client.get(url).await.unwrap_or_default();
        let abs=if let Some(a)=s["abstract"].as_str().filter(|a|!a.is_empty()){json!(a)}
        else{
            let c=client.get(endpoint(CROSS,doi,&[])).await.unwrap_or_default();
            json!(c["message"]["abstract"].as_str().map(|a|input::clean(&regex::Regex::new("<[^>]+>").unwrap().replace_all(a," "))))
        };
        r["abstract"]=abs;
    }
    r
}
