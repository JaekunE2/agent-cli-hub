// Only the primary instance owns background work unless explicitly enabled.
fn flag(value: Option<&str>, port: u16) -> bool {
    match value {
        Some("1") => true,
        Some("0") => false,
        _ => port == 7777,
    }
}
pub(crate) fn enabled(port: u16, key: &str) -> bool {
    flag(std::env::var(key).ok().as_deref(), port)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn side_instances_need_explicit_opt_in() {
        for port in [0, 7777, 7780, 65535] {
            for value in [None, Some(""), Some("true"), Some(" 1")] {
                assert_eq!(flag(value, port), port == 7777);
            }
            assert!(flag(Some("1"), port));
            assert!(!flag(Some("0"), port));
        }
    }
}
