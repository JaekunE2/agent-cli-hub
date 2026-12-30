use super::*;
#[test]
fn fixed_diagnostics(){
    for (failure,expected) in [
        ("invalid api key private-text",AUTH),
        ("individual quota reached. Resets in 50h.",QUOTA),
        ("HTTP 429 Too many requests",LIMIT),
        ("model demo not supported",MODEL),
        ("connection failed: private-text",CONNECTION)
    ]{
        let (id,msg)=cli_failure(failure);
        assert_eq!((id,msg),expected);
        assert_eq!(code(msg),id);
        assert!(!msg.contains("private-text"));
    }
    assert_eq!(cli_failure("worker 940155 failed").0,"CLI_FAILED");
}
