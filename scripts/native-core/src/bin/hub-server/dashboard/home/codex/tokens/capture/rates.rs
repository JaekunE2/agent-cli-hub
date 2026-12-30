use super::*;
impl Cursor{
    pub(super) fn rates(&mut self,r:&V)->Option<f64>{
        if !matches!(text(&r["limit_id"]),""|"codex"){return None}
        let week=[&r["primary"],&r["secondary"]].into_iter().find(|v|v["window_minutes"]==10080)?;
        self.end=week["resets_at"].as_i64()?;
        self.plan=label(&r["plan_type"]).to_lowercase();
        pct(&week["used_percent"])
    }
}
