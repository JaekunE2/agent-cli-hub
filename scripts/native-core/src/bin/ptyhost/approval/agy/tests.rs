use super::*;

#[test]
fn agy_busy_and_compose(){
    let sample=|s:&str|signal(&s.lines().map(str::to_string).collect::<Vec<_>>());
    assert_eq!(sample("⠋ Running command… 10s\n>"),Signal::Busy);
    assert_eq!(sample("⠋ thinking... (esc to cancel)\n>"),Signal::Busy);
    assert_eq!(sample("Old working…\n>\n\n"),Signal::Ready);
    assert_eq!(sample("Generating..."),Signal::Busy);
    assert_eq!(sample("Cancelled"),Signal::Quiet);
    assert_eq!(sample("ctrl+c to stop"),Signal::Busy);
}

#[test]
fn agy_resize_does_not_replay_busy(){
    for at in [50,1200,2900]{
        assert!(!streaming(20_000,17_600,0,20_000+at));
        assert!(!streaming(20_000,10_000,18_200,20_000+at));
    }
    assert!(streaming(23_000,10_000,18_200,23_300));
    assert!(!streaming(23_000,10_000,18_200,24_800));
}
