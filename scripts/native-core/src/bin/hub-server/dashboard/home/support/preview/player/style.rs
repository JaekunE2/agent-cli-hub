use super::*;
use std::collections::BTreeMap;
mod sources;
mod persist;
mod selection;
type Fingerprint=[u8;32];
#[derive(Default)]
pub(super) struct Draft{
    pub rules:BTreeMap<(String,String),String>,
    pub files:BTreeMap<String,Fingerprint>,
    pub sheet:Option<String>
}
pub(super) fn digest(bytes:&[u8])->Fingerprint{Sha256::digest(bytes).into()}
impl Player{
    pub async fn style(&mut self,b:&V)->Result<()>{
        if self.selected.is_empty(){return Err(BAD)}
        let key=text(&b["key"]);
        let value=text(&b["value"]);
        let unit=match key{
            "color"|"background-color" if value.len()==7&&value.starts_with('#')&&
                value.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)=>"",
            "margin"|"padding"|"border-radius"|"gap"|"font-size" if (1..=3).contains(&value.len())&&
                value.bytes().all(|x|x.is_ascii_digit())=>"px",
            _=>return Err(BAD)
        };
        // Only selectors derived from CDP hit testing are ever written to disk.
        let mut next=self.draft.rules.clone();
        for s in &self.selected{
            self.browser.find(s).await.map_err(|_|CONFLICT)?;
            next.insert((s.clone(),key.into()),format!("{s} {{ {key}: {value}{unit} !important; }}"));
        }
        if next.len()>210{return Err(BAD)}
        let rules=std::mem::replace(&mut self.draft.rules,next);
        if let Err(e)=self.refresh_css().await{self.draft.rules=rules;return Err(e)}
        Ok(())
    }
    pub(super) async fn refresh_css(&mut self)->Result<()>{
        if self.draft.rules.is_empty(){return Ok(())}
        let frame=self.entry_frame().await?;
        let b=&mut self.browser;
        if self.draft.sheet.is_none(){
            b.tab("DOM.enable",json!({})).await.map_err(|_|IO)?;
            b.tab("CSS.enable",json!({})).await.map_err(|_|IO)?;
            let v=b.tab("CSS.createStyleSheet",json!({"frameId":frame})).await.map_err(|_|IO)?;
            self.draft.sheet=Some(v["styleSheetId"].as_str().ok_or(IO)?.to_owned());
        }
        let text=self.draft.rules.values().cloned().collect::<Vec<_>>().join("\n");
        b.tab("CSS.setStyleSheetText",json!({"styleSheetId":self.draft.sheet,"text":text})).await.map_err(|_|IO)?;
        Ok(())
    }
}
