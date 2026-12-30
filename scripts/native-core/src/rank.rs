pub fn review_rank(value: String) -> i32 {
    let levels = [
        "strong reject",
        "reject",
        "weak reject",
        "borderline",
        "weak accept",
        "accept",
        "strong accept",
    ];
    let text = value
        .to_lowercase()
        .replace(['-', '_'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    levels
        .iter()
        .rposition(|s| text.starts_with(s))
        .or_else(|| levels.iter().rposition(|s| text.contains(s)))
        .map_or(-1, |i| i as i32)
}
