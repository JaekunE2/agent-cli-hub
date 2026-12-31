use std::{fs,io,path::Path};

// Held for the lifetime of the server or the import transaction.
pub fn acquire(target:&Path)->io::Result<fs::File>{
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_DELETE_ON_CLOSE;
        fs::OpenOptions::new().create_new(true).write(true).share_mode(0)
            .custom_flags(FILE_FLAG_DELETE_ON_CLOSE).open(target.join(".import-lock"))
    }
    #[cfg(unix)]{
        let file=fs::File::open(target)?;
        file.try_lock().map_err(io::Error::from)?;
        Ok(file)
    }
}
