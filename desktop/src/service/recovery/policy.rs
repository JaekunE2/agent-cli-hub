use std::time::{Duration, Instant};

#[derive(Default)]
pub(super) struct Policy {
    attempts: Vec<Instant>,
    waiting: Option<(u32, Instant)>,
    blocked: Option<u32>,
}

impl Policy {
    pub(super) fn observe(&mut self, pid: u32, now: Instant) -> bool {
        if self.blocked == Some(pid) { return false; }
        self.attempts.retain(|t| now.duration_since(*t) < Duration::from_secs(600));
        let Some(&seconds) = [1, 15, 45].get(self.attempts.len()) else {
            self.blocked = Some(pid);
            return false;
        };
        match self.waiting {
            Some((last, at)) if last == pid => {
                if now < at { return false; }
                self.attempts.push(now);
                self.waiting = None;
                true
            }
            _ => {
                self.waiting = Some((pid, now + Duration::from_secs(seconds)));
                false
            }
        }
    }
    pub(super) fn abort(&mut self, pid: u32) { self.blocked = Some(pid); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn backs_off_on_confirmed_exits_and_does_not_resurrect_blocked_server() {
        let mut policy = Policy::default();
        let start = Instant::now();
        let mut now = start;
        for (id, wait) in [(1, 1), (2, 15), (3, 45)] {
            assert!(!policy.observe(id, now));
            now += Duration::from_secs(wait);
            assert!(!policy.observe(id, now - Duration::from_millis(1)));
            assert!(policy.observe(id, now));
        }
        assert!(!policy.observe(4, now));
        now += Duration::from_secs(601);
        assert!(!policy.observe(4, now));
        assert!(!policy.observe(5, now));
        assert!(policy.observe(5, now + Duration::from_secs(1)));
        policy.abort(5);
        assert!(!policy.observe(5, now + Duration::from_secs(100)));
    }
}
