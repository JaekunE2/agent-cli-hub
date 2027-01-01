use std::io::{self,Write};

pub(super) struct Input<W>(pub(super) W);

impl<W:Write> Write for Input<W>{
    fn write(&mut self,bytes:&[u8])->io::Result<usize>{
        // Codex treats a burst ending in Enter as a multiline paste. Keep the
        // split inside this PTY's serial writer so user input cannot interleave.
        if let Some(cmd)=bytes.strip_suffix(b"\r").filter(|s|s.starts_with(b"/model ")&&
            !s.iter().any(u8::is_ascii_control)){
            self.0.write_all(cmd)?;
            self.0.flush()?;
            std::thread::sleep(std::time::Duration::from_millis(250));
            return Ok(cmd.len())
        }
        self.0.write(bytes)
    }
    fn flush(&mut self)->io::Result<()>{self.0.flush()}
}

#[test]
fn split_model_enter_but_not_pasted_or_other_input(){
    let mut writer=Input(Vec::new());
    let cmd=b"/model gpt-6.2-sol --reasoning=high\r";
    assert_eq!(writer.write(cmd).unwrap(),cmd.len()-1);
    writer.write_all(b"\r").unwrap();
    assert_eq!(writer.0,cmd);
    for other in ["hello\r","/model\r","/model a\nb\r","/model a","/fast on\r"]{
        assert_eq!(writer.write(other.as_bytes()).unwrap(),other.len());
    }
}
