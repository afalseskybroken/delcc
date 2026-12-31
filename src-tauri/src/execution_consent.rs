//! Source execution authorizations live for one app process, never in the toolchain registry.
use super::{lock, DebuggerConsent};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Operation {
    Compile,
    Run,
}

#[derive(Default)]
struct Grants {
    compile: bool,
    run: bool,
    refused: Option<Instant>,
}

#[derive(Default)]
pub(super) struct ExecutionConsent(Mutex<Grants>);

impl ExecutionConsent {
    // Called while holding the exclusive job slot. Stop must be able to cancel
    // a pending prompt without waiting for either the dialog or a build.
    pub(super) fn require(&self, op: Operation, cancel: &AtomicBool) -> Result<(), String> {
        self.authorize(op, cancel, || prompt(op, cancel))
    }

    fn authorize(
        &self,
        op: Operation,
        cancel: &AtomicBool,
        ask: impl FnOnce() -> DebuggerConsent,
    ) -> Result<(), String> {
        let cancelled = || cancel.load(Ordering::SeqCst);
        if cancelled() {
            return Err("CPH: cancelled".into());
        }
        {
            let grants = lock(&self.0);
            if grants.run || (op == Operation::Compile && grants.compile) {
                return Ok(());
            }
            if grants
                .refused
                .is_some_and(|at| at.elapsed() < Duration::from_secs(2))
            {
                return Err("CPH: approval declined; wait a moment before trying again".into());
            }
        }
        let decision = ask();
        let mut grants = lock(&self.0);
        if cancelled() || decision == DebuggerConsent::Cancelled {
            return Err("CPH: cancelled".into());
        }
        match decision {
            DebuggerConsent::Approved => {
                grants.compile = true;
                grants.run |= op == Operation::Run;
                Ok(())
            }
            DebuggerConsent::Unavailable => {
                Err("CPH: running or compiling source requires native approval on Windows".into())
            }
            _ => {
                grants.refused = Some(Instant::now());
                Err("CPH: execution was not approved".into())
            }
        }
    }

    #[cfg(test)]
    pub(super) fn allow_fixture(&self) {
        self.authorize(Operation::Run, &AtomicBool::new(false), || {
            DebuggerConsent::Approved
        })
        .unwrap();
    }
}

#[cfg(all(windows, not(test)))]
fn prompt(op: Operation, cancel: &AtomicBool) -> DebuggerConsent {
    let (title, question) = match op {
        Operation::Run => ("delcc — allow local runs?", "Allow Run and Compile until you close delcc? Programs can read your files and use the network, even at low integrity."),
        Operation::Compile => ("delcc — allow compilation?", "Allow compilation and syntax checks until you close delcc? This does not authorize Run."),
    };
    super::confirm_debugger_dialog(title, &format!("{question}\r\n\r\nCompilers run with your full permissions. Only approve if you just requested this. Review imported code before using it."), cancel)
}

#[cfg(any(not(windows), test))]
fn prompt(_: Operation, _: &AtomicBool) -> DebuggerConsent {
    DebuggerConsent::Unavailable
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn approval_is_per_process_and_compile_cannot_authorize_run() {
        let state = ExecutionConsent::default();
        let cancel = AtomicBool::new(false);
        state
            .authorize(Operation::Compile, &cancel, || DebuggerConsent::Approved)
            .unwrap();
        state.require(Operation::Compile, &cancel).unwrap();
        assert!(state.require(Operation::Run, &cancel).is_err());
        state.allow_fixture();
        state.require(Operation::Run, &cancel).unwrap();
        assert!(ExecutionConsent::default()
            .require(Operation::Run, &cancel)
            .is_err());
    }

    #[test]
    fn stop_and_refusal_never_grant_execution() {
        let state = ExecutionConsent::default();
        let cancel = AtomicBool::new(false);
        assert!(state
            .authorize(Operation::Run, &cancel, || {
                cancel.store(true, Ordering::SeqCst);
                DebuggerConsent::Approved
            })
            .is_err());
        cancel.store(false, Ordering::SeqCst);
        assert!(state
            .authorize(Operation::Run, &cancel, || DebuggerConsent::Refused)
            .is_err());
        assert!(state
            .authorize(Operation::Run, &cancel, || panic!("cooldown"))
            .is_err());
        assert!(!lock(&state.0).compile);
    }
}
