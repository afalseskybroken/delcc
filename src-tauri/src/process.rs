//! Bounded child ownership. A failed OS termination never turns cleanup into an
//! unbounded wait; retained children consume the same fixed admission budget.
use std::io;
use std::ops::{Deref, DerefMut};
use std::process::{Child, Command, ExitStatus};
use std::sync::{mpsc, OnceLock};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

/// Decode a bounded process-output prefix without inventing a replacement
/// character when the display limit splits a valid UTF-8 character.
pub(crate) fn decode_output(bytes:&[u8], truncated:bool)->String {
    let mut end=bytes.len();
    if truncated {
        // Only trim an incomplete final code point; genuine invalid bytes retain
        // the same lossy decoding policy as program output elsewhere.
        let start=end.saturating_sub(4);
        for i in (start..end).rev() {
            if bytes[i] & 0xc0 != 0x80 {
                // The remaining prefix must be incomplete, rather than invalid
                // (for example an overlong E0 80 sequence), to omit it.
                if std::str::from_utf8(&bytes[i..]).err().is_some_and(|error| error.error_len().is_none()) { end=i; }
                break;
            }
        }
    }
    String::from_utf8_lossy(&bytes[..end]).into_owned()
}

const MAX_CHILDREN: usize = 64;
const REAP_LIMIT: Duration = Duration::from_secs(2);
static OWNED: AtomicUsize = AtomicUsize::new(0);
struct Permit;
impl Drop for Permit { fn drop(&mut self) { OWNED.fetch_sub(1, Ordering::SeqCst); } }
struct Retired { child: Child, _permit: Permit, cleanup: Option<std::path::PathBuf> }
impl Retired {
    fn cleanup_if_exited(&mut self) -> bool {
        if !matches!(self.child.try_wait(), Ok(Some(_))) { return false; }
        if let Some(dir) = self.cleanup.take() { let _ = std::fs::remove_dir_all(dir); }
        true
    }
}
fn handoff_retired(sender: &mpsc::SyncSender<Retired>, owned: Retired) -> Result<(), Retired> {
    sender.send(owned).map_err(|error| error.0)
}
fn reaper() -> &'static mpsc::SyncSender<Retired> {
    static REAPER: OnceLock<mpsc::SyncSender<Retired>> = OnceLock::new();
    REAPER.get_or_init(|| {
        let (tx, rx) = mpsc::sync_channel::<Retired>(MAX_CHILDREN);
        std::thread::spawn(move || {
            let mut children: Vec<Retired> = Vec::new();
            loop {
                children.extend(rx.try_iter());
                children.retain_mut(|owned| {
                    if owned.cleanup_if_exited() { return false; }
                    let _ = owned.child.kill(); // an owned handle, never a recycled PID
                    true
                });
                std::thread::sleep(Duration::from_millis(100));
            }
        });
        tx
    })
}

fn terminate_with<T>(budget:Duration,mut operation:impl FnMut(bool)->io::Result<Option<T>>)->io::Result<T> {
    let kill_error=operation(true).err();
    let deadline=Instant::now()+budget;
    loop {
        if let Some(status)=operation(false)? {return Ok(status);}
        if Instant::now()>=deadline {
            return Err(io::Error::new(io::ErrorKind::TimedOut,match kill_error {
                Some(e)=>format!("termination not verified: kill failed ({e})"),
                None=>"termination not verified before deadline".to_string(),
            }));
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

pub(crate) struct ManagedChild { child: Option<Child>, permit: Option<Permit>, cleanup: Option<std::path::PathBuf> }
impl Deref for ManagedChild { type Target=Child; fn deref(&self)->&Child { self.child.as_ref().expect("owned child") } }
impl DerefMut for ManagedChild { fn deref_mut(&mut self)->&mut Child { self.child.as_mut().expect("owned child") } }
impl ManagedChild {
    pub(crate) fn cleanup_dir(&mut self, dir: std::path::PathBuf) { self.cleanup=Some(dir); }
    pub(crate) fn wait_for(&mut self, budget: Duration) -> io::Result<ExitStatus> {
        let deadline = Instant::now() + budget;
        loop {
            if let Some(status) = self.try_wait()? { return Ok(status); }
            if Instant::now() >= deadline { return Err(io::Error::new(io::ErrorKind::TimedOut, "process termination not verified before deadline")); }
            std::thread::sleep(Duration::from_millis(10));
        }
    }
    pub(crate) fn terminate_and_wait(&mut self)->io::Result<ExitStatus> {
        let child=self.child.as_mut().expect("owned child");
        terminate_with(REAP_LIMIT,|terminate| if terminate {child.kill().map(|_|None)} else {child.try_wait()})
    }
    /// Shadow Child::wait so all native cleanup paths retain a deadline.
    #[cfg(windows)]
    pub(crate) fn wait(&mut self) -> io::Result<ExitStatus> { self.wait_for(REAP_LIMIT) }
}
impl Drop for ManagedChild {
    fn drop(&mut self) {
        let Some(mut child) = self.child.take() else { return; };
        let permit = self.permit.take().expect("child admission permit");
        if matches!(child.try_wait(), Ok(Some(_))) {
            if let Some(dir)=self.cleanup.take() { let _=std::fs::remove_dir_all(dir); }
            return;
        }
        let _ = child.kill();
        if matches!(child.try_wait(), Ok(Some(_))) {
            if let Some(dir)=self.cleanup.take() { let _=std::fs::remove_dir_all(dir); }
            return;
        }
        // Capacity cannot fill: queued, reaping and active children collectively own
        // at most MAX_CHILDREN permits. The receiver owns every unverified handle.
        if let Err(owned) = handoff_retired(reaper(), Retired { child, _permit: permit, cleanup:self.cleanup.take() }) {
            eprintln!("delcc: process reaper unavailable; termination unverified; retaining workspace {:?}", owned.cleanup);
            // The receiver is gone: retain the unverified handle, admission permit
            // and directory until process exit instead of silently releasing them.
            // MAX_CHILDREN bounds these deliberately retained failed handoffs.
            std::mem::forget(owned);
        }
    }
}
pub(crate) fn spawn(command: &mut Command) -> io::Result<ManagedChild> {
    // Keep the admission primitive compatible with the declared Rust 1.90 MSRV.
    let mut owned = OWNED.load(Ordering::SeqCst);
    loop {
        if owned >= MAX_CHILDREN {
            return Err(io::Error::other("process capacity held by active or unreaped children"));
        }
        match OWNED.compare_exchange_weak(owned, owned + 1, Ordering::SeqCst, Ordering::SeqCst) {
            Ok(_) => break,
            Err(observed) => owned = observed,
        }
    }
    let permit = Permit;
    match command.spawn() {
        Ok(child) => Ok(ManagedChild { child:Some(child), permit:Some(permit), cleanup:None }),
        Err(e) => Err(e),
    }
}
pub(crate) fn status(command: &mut Command, budget: Duration) -> io::Result<ExitStatus> {
    let mut child = spawn(command)?;
    child.wait_for(budget)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn truncated_output_omits_only_a_valid_incomplete_utf8_suffix() {
        assert_eq!(decode_output(b"ok\xe7\x95", true), "ok");
        assert_eq!(decode_output(b"ok\xe7\x95", false), "ok\u{fffd}");
        for bytes in [b"\xe0\x80".as_slice(), b"\xed\xa0", b"\xf0\x80", b"\xf4\x90", b"\xff"] {
            assert_eq!(decode_output(bytes, true), String::from_utf8_lossy(bytes));
        }
        assert_eq!(decode_output(b"\xff\xe7\x95", true), "\u{fffd}");
        assert_eq!(decode_output("complete界".as_bytes(), true), "complete界");
    }

    #[test]
    fn a_refused_kill_has_a_bounded_poll_and_explicit_error() {
        let start=Instant::now();let mut kills=0;let mut polls=0;
        let result:io::Result<u8>=terminate_with(Duration::from_millis(15),|kill| {
            if kill {kills+=1;Err(io::Error::new(io::ErrorKind::PermissionDenied,"injected denial"))}
            else {polls+=1;Ok(None)}
        });
        let error=result.unwrap_err();assert_eq!(error.kind(),io::ErrorKind::TimedOut);
        assert!(error.to_string().contains("injected denial"));assert_eq!(kills,1);assert!(polls>0);
        assert!(start.elapsed()<Duration::from_secs(1));
        let already_exited=terminate_with(Duration::ZERO,|kill| if kill {Err(io::Error::other("already gone"))} else {Ok(Some(7))}).unwrap();
        assert_eq!(already_exited,7);
    }
    #[test]
    fn bounded_status_and_owned_child_return_real_exit_codes() {
        #[cfg(windows)] let mut command = { let mut c=Command::new("cmd"); c.args(["/c", "exit", "7"]); c };
        #[cfg(not(windows))] let mut command = { let mut c=Command::new("sh"); c.args(["-c", "exit 7"]); c };
        let status=status(&mut command,Duration::from_secs(5)).unwrap();
        assert_eq!(status.code(),Some(7));
    }
    #[test]
    fn status_timeout_does_not_wait_for_the_child() {
        #[cfg(windows)] let mut command = { let mut c=Command::new("cmd"); c.args(["/c", "for /l %i in (1,1,2147483647) do @rem"]); c };
        #[cfg(not(windows))] let mut command = { let mut c=Command::new("sh"); c.args(["-c", "sleep 5"]); c };
        let started=Instant::now();
        assert_eq!(status(&mut command,Duration::from_millis(30)).unwrap_err().kind(),io::ErrorKind::TimedOut);
        assert!(started.elapsed()<Duration::from_secs(2));
    }

    #[test]
    fn failed_retirement_keeps_live_child_directory_until_verified_exit() {
        let dir = std::env::temp_dir().join(format!("delcc-retirement-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("owned-marker"), b"retained until death").unwrap();
        #[cfg(windows)] let mut command = { let mut c=Command::new("cmd"); c.args(["/c", "for /l %i in (1,1,2147483647) do @rem"]); c };
        #[cfg(not(windows))] let mut command = { let mut c=Command::new("sh"); c.args(["-c", "exec sleep 30"]); c };
        let mut managed = spawn(&mut command).unwrap();
        let refused = terminate_with(Duration::from_millis(15), |kill| {
            if kill { Err(io::Error::new(io::ErrorKind::PermissionDenied, "injected kill refusal")) }
            else { managed.try_wait() }
        });
        assert_eq!(refused.unwrap_err().kind(), io::ErrorKind::TimedOut);
        let mut owned = Retired { child: managed.child.take().unwrap(), _permit: managed.permit.take().unwrap(), cleanup: Some(dir.clone()) };
        assert!(!owned.cleanup_if_exited());
        assert!(dir.join("owned-marker").is_file());
        let (sender, receiver) = mpsc::sync_channel(1);
        drop(receiver);
        let mut returned = match handoff_retired(&sender, owned) {
            Err(owned) => owned,
            Ok(()) => panic!("disconnected handoff must return ownership"),
        };
        assert!(returned.child.try_wait().unwrap().is_none());
        assert!(dir.join("owned-marker").is_file(), "failed handoff must not delete a live child's files");
        returned.child.kill().unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        while !returned.cleanup_if_exited() {
            assert!(Instant::now() < deadline, "fixture termination must be verified");
            std::thread::sleep(Duration::from_millis(5));
        }
        assert!(!dir.exists(), "only a confirmed exit permits directory removal");
    }
}
