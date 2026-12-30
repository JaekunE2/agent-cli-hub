use super::*;
impl Screen{
    // A read-only overview must never cause input. Only an existing user queue
    // can advance a fresh CLI's non-permission startup menu, once.
    pub(in crate::chat) fn startup(&self,t:&mut Term){
        let Some(keys)=self.navigation.as_deref()else{return};
        if self.search||self.draft||self.busy||self.end!=t.buf.end||t.write!=0||t.prompt.input_seq!=0||
            t.meta["needsInput"]==true||t.meta["startupBlock"].is_string()||t.output_at<t.started||
            !t.meta["remoteRun"].is_null()||!t.meta["projectTask"].is_null()||t.meta["operator"]==true||
            t.meta["restoring"]==true||t.meta["research"]==true||t.meta["appSession"]==true||
            t.meta["hasInitialPrompt"]==true||t.meta["lastInputAt"].as_u64().is_some_and(|v|v>0)||
            t.meta["spawnedAt"].as_u64().is_none()||t.meta["queuedChat"][0]["afterTurn"]==true||
            !matches!(t.meta["agent"].as_str(),Some("codex"|"claude"|"agy")){return}
        let clock=now();
        if clock.saturating_sub(t.started)>45_000||clock.saturating_sub(t.output_at)<350{return}
        let order=t.input_order.clone();
        let Ok(_guard)=order.try_lock()else{return};
        if t.write(keys){t.write=clock}
    }
}
