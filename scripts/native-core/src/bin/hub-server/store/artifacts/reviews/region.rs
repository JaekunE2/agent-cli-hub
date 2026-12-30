use super::*;
use std::sync::LazyLock;
static HEADER:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"\n#\d+\r?\n").unwrap());
static ID:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"^#[A-Za-z][A-Za-z0-9_-]{0,47}$").unwrap());
pub(super) fn parse(row:&V)->V{
    let s=text(&row["message"]).split("\n코멘트:").next().unwrap_or("");
    let Some(body)=HEADER.split(s).nth(1)else{return V::Null};
    let values=|key:&str|{
        let line=body.lines().find_map(|l|l.strip_prefix(key))?;
        let mut parts=line.split(',').map(|x|x.trim().parse::<f64>().ok().filter(|n|n.is_finite()&&n.abs()<1e8));
        let rect=[parts.next()??,parts.next()??,parts.next()??,parts.next()??];
        (parts.next().is_none()&&rect[2]>=0.0&&rect[3]>=0.0).then_some(rect)
    };
    if row["kind"]=="image"{
        if let Some(r)=values("선택 영역 (왼쪽%, 위%, 너비%, 높이%):").filter(|v|v.iter().all(|x|(0.0..=100.0).contains(x))){
            return json!({"rect":r})
        }
        return V::Null
    }
    let selector=body.lines().find_map(|s|s.strip_prefix("HTML 요소: ")).filter(|s|ID.is_match(s));
    let rect=values("문서 좌표 (왼쪽, 위, 너비, 높이):");
    if selector.is_none()&&rect.is_none(){return V::Null}
    json!({"selector":selector,"rect":rect,"point":body.starts_with("HTML 클릭 좌표")})
}
