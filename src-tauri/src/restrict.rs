// src-tauri/src/restrict.rs
// pass #159-#160 (wave-c C1, He's epic): the SELF-RESTRICTING INTERMEDIATE.
//
// The architecture that actually works without privileges: CreateProcessAsUserW
// requires SeAssignPrimaryTokenPrivilege (the ingredient bisect proved it — even a
// bare duplicate of the caller's own token fails with ACCESS_DENIED on an
// interactive account), so the token is never duplicated and never handed to
// CreateProcessAsUser. Instead the capture wraps every untrusted contest-code RUN in THIS
// executable with the magic argv; the intermediate branch runs before any app
// setup and RESTRICTS ITS OWN PROCESS TOKEN — the MSDN DropMyPermissions pattern:
//
//   - privileges removed except already-enabled SeChangeNotifyPrivilege (traversal),
//   - the Administrators group marked deny-only, best-effort (AdjustTokenGroups),
//   - the NETWORK group marked deny-only, best-effort (AdjustTokenGroups; pass #163/W12-08),
//   - the integrity level set to LOW (SetTokenInformation),
//
// all unprivileged on your own process token, then CreateProcessW's the child with
// bInheritHandles — the child inherits the restricted token AND the capture's
// stdio (the spool stdin and the output pipes pass straight through). The capture's
// poll loop, the Job containment, and kill_tree wrap the intermediate and reach the
// whole tree unchanged. The session tmp dir carries a LOW mandatory label (the
// sandboxed child's only writable corner).
//
// Residuals, disclosed: the Network group deny covers authenticated connections
// only; the compile step (trusted toolchains) and the debug lane are not
// sandboxed; the NUL-device substitution covers the streams the capture did not
// pipe (delcc is a windows-subsystem binary — a NULL std handle with
// STARTF_USESTDHANDLES failed CreateProcess with ERROR_FILE_NOT_FOUND, caught by
// the launcher's own live fire).
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, SetLastError, LocalFree, GENERIC_READ, GENERIC_WRITE, HANDLE, LUID,
    ERROR_INSUFFICIENT_BUFFER, ERROR_NOT_ALL_ASSIGNED};
use windows_sys::Win32::Security::{
    AdjustTokenGroups, AdjustTokenPrivileges, GetLengthSid, GetTokenInformation,
    LookupPrivilegeValueW, SetTokenInformation, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED,
    SE_PRIVILEGE_REMOVED,
    SID_AND_ATTRIBUTES, TokenIntegrityLevel, TOKEN_ADJUST_GROUPS, TOKEN_ADJUST_PRIVILEGES,
    TOKEN_ADJUST_SESSIONID, TOKEN_ADJUST_DEFAULT, TOKEN_GROUPS, TOKEN_MANDATORY_LABEL,
    TOKEN_QUERY, TOKEN_WRITE, TOKEN_PRIVILEGES, TokenPrivileges,
};
use windows_sys::Win32::Security::Authorization::ConvertStringSidToSidW;
use windows_sys::Win32::System::SystemServices::SE_GROUP_USE_FOR_DENY_ONLY;
use windows_sys::Win32::System::Console::GetStdHandle;
use windows_sys::Win32::Storage::FileSystem::CreateFileW;
use windows_sys::Win32::System::Threading::{
    CreateProcessW, GetCurrentProcess, GetExitCodeProcess, OpenProcessToken,
    WaitForSingleObject, INFINITE,
};

const STD_INPUT_HANDLE: u32 = 0xFFFF_FFF6;
const STD_OUTPUT_HANDLE: u32 = 0xFFFF_FFF5;
const STD_ERROR_HANDLE: u32 = 0xFFFF_FFF4;
const STARTF_USESTDHANDLES: u32 = 0x100;
const TOKEN_INTEGRITY_LOW: &str = "S-1-16-4096";
const NUL_DEVICE: &str = "\\\\.\\NUL";

fn ensure_stream(h: HANDLE, access: u32) -> HANDLE {
    const INVALID: HANDLE = -1isize as HANDLE;
    if !h.is_null() && h != INVALID {
        return h;
    }
    unsafe {
        use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
        let sa = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: std::ptr::null_mut(),
            bInheritHandle: 1,
        };
        let path = wide(NUL_DEVICE);
        let handle = CreateFileW(
            path.as_ptr(),
            access,
            0x1 | 0x2, // FILE_SHARE_READ | FILE_SHARE_WRITE
            &sa,
            3, // OPEN_EXISTING
            0,
            std::ptr::null_mut(),
        );
        if handle == INVALID {
            return std::ptr::null_mut();
        }
        handle
    }
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

// Keep only the caller's already-enabled traversal privilege. Every other held
// privilege is removed from this short-lived intermediate token, not merely
// disabled: code in the child can reopen its own process token, so disabled
// privileges would otherwise remain available to re-enable. A disabled or absent
// traversal privilege is removed too. Preserving enabled traversal grants no file
// read/write access; LOW integrity and target ACLs still decide those.
fn remove_untrusted_privileges(token: HANDLE) -> Result<(), String> {
    unsafe {
        let mut traversal: LUID = std::mem::zeroed();
        let name = wide("SeChangeNotifyPrivilege");
        if LookupPrivilegeValueW(std::ptr::null(), name.as_ptr(), &mut traversal) == 0 {
            return Err(format!("LookupPrivilegeValueW(traversal) failed ({})", GetLastError()));
        }
        let mut bytes = 0;
        let first = GetTokenInformation(token, TokenPrivileges, std::ptr::null_mut(), 0, &mut bytes);
        if first != 0 || GetLastError() != ERROR_INSUFFICIENT_BUFFER {
            return Err(format!("GetTokenInformation(privileges size) failed ({})", GetLastError()));
        }
        let mut buffer = vec![0usize; (bytes as usize).div_ceil(std::mem::size_of::<usize>())];
        if GetTokenInformation(token, TokenPrivileges, buffer.as_mut_ptr().cast(), bytes, &mut bytes) == 0 {
            return Err(format!("GetTokenInformation(privileges) failed ({})", GetLastError()));
        }
        let privileges = buffer.as_mut_ptr().cast::<TOKEN_PRIVILEGES>();
        let offset = std::mem::offset_of!(TOKEN_PRIVILEGES, Privileges);
        if offset > bytes as usize {
            return Err("GetTokenInformation returned a truncated privilege list".into());
        }
        let count = (*privileges).PrivilegeCount as usize;
        if count > (bytes as usize - offset) / std::mem::size_of::<LUID_AND_ATTRIBUTES>() {
            return Err("GetTokenInformation returned an invalid privilege list".into());
        }
        let entries = std::slice::from_raw_parts_mut(
            std::ptr::addr_of_mut!((*privileges).Privileges).cast::<LUID_AND_ATTRIBUTES>(), count,
        );
        for entry in entries {
            let is_traversal = entry.Luid.LowPart == traversal.LowPart && entry.Luid.HighPart == traversal.HighPart;
            entry.Attributes = if is_traversal && entry.Attributes & SE_PRIVILEGE_ENABLED != 0 {
                SE_PRIVILEGE_ENABLED
            } else {
                SE_PRIVILEGE_REMOVED
            };
        }
        SetLastError(0);
        let adjusted = AdjustTokenPrivileges(token, 0, privileges, 0, std::ptr::null_mut(), std::ptr::null_mut());
        let error = GetLastError();
        if adjusted == 0 || error == ERROR_NOT_ALL_ASSIGNED {
            return Err(format!("AdjustTokenPrivileges(remove untrusted privileges) failed ({error})"));
        }
        Ok(())
    }
}

// The self-restriction, on the intermediate's OWN process token. Every step is
// unprivileged when applied to your own token (lowering is always allowed).
// Returns Err with the failing step — the caller refuses the run (fail-closed,
// the W11-02 doctrine: a run without its promised containment does not happen).
pub fn self_restrict() -> Result<(), String> {
    unsafe {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(
            GetCurrentProcess(),
            TOKEN_ADJUST_PRIVILEGES | TOKEN_ADJUST_GROUPS | TOKEN_ADJUST_SESSIONID
                | TOKEN_ADJUST_DEFAULT | TOKEN_QUERY | TOKEN_WRITE,
            &mut token,
        ) == 0
        {
            return Err(format!("OpenProcessToken failed ({})", GetLastError()));
        }

        // 1) irreversibly remove privileges except already-enabled traversal.
        if let Err(error) = remove_untrusted_privileges(token) {
            CloseHandle(token);
            return Err(error);
        }

        // 2) the Administrators group deny-only. BEST-EFFORT: on a non-elevated
        // token the group is already deny-only and the call refuses to touch it —
        // the deny is in effect either way.
        let mut admin_w = wide("S-1-5-32-544");
        let mut admin_sid: *mut std::ffi::c_void = std::ptr::null_mut();
        if ConvertStringSidToSidW(admin_w.as_mut_ptr(), &mut admin_sid) != 0 {
            let groups = TOKEN_GROUPS {
                GroupCount: 1,
                Groups: [SID_AND_ATTRIBUTES {
                    Sid: admin_sid,
                    Attributes: SE_GROUP_USE_FOR_DENY_ONLY as u32,
                }],
            };
            let _ = AdjustTokenGroups(token, 0, &groups, 0, std::ptr::null_mut(), std::ptr::null_mut());
            LocalFree(admin_sid as _);
        }

        // 2b) pass #163 (wave-12 W12-08): the NETWORK group deny-only, BEST-EFFORT.
        // The #159 design disclosed it but the code never applied it. An interactive
        // logon token usually does not carry S-1-5-2, so this is a no-op there (the
        // disclosed residual); where the group IS present, denying it blocks
        // authenticated network access. LOW integrity itself does NOT block outbound
        // calls at the user's rights — disclosed in SECURITY.md.
        let mut net_w = wide("S-1-5-2");
        let mut net_sid: *mut std::ffi::c_void = std::ptr::null_mut();
        if ConvertStringSidToSidW(net_w.as_mut_ptr(), &mut net_sid) != 0 {
            let groups = TOKEN_GROUPS {
                GroupCount: 1,
                Groups: [SID_AND_ATTRIBUTES {
                    Sid: net_sid,
                    Attributes: SE_GROUP_USE_FOR_DENY_ONLY as u32,
                }],
            };
            let _ = AdjustTokenGroups(token, 0, &groups, 0, std::ptr::null_mut(), std::ptr::null_mut());
            LocalFree(net_sid as _);
        }

        // 3) LOW integrity. THE SIZE GOTCHA: the buffer is LABEL + the SID's actual
        // length — a hardcoded +8 is wrong on x64 and fails with ACCESS_DENIED
        // (caught by this module's own test in pass #159).
        let mut low_w = wide(TOKEN_INTEGRITY_LOW);
        let mut low_sid: *mut std::ffi::c_void = std::ptr::null_mut();
        if ConvertStringSidToSidW(low_w.as_mut_ptr(), &mut low_sid) == 0 {
            CloseHandle(token);
            return Err(format!("ConvertStringSidToSidW(integrity) failed ({})", GetLastError()));
        }
        let label = TOKEN_MANDATORY_LABEL {
            Label: SID_AND_ATTRIBUTES { Sid: low_sid, Attributes: 0 },
        };
        let ok = SetTokenInformation(
            token,
            TokenIntegrityLevel,
            &label as *const TOKEN_MANDATORY_LABEL as *const std::ffi::c_void,
            (std::mem::size_of::<TOKEN_MANDATORY_LABEL>() as u32) + GetLengthSid(low_sid),
        );
        LocalFree(low_sid as _);
        CloseHandle(token);
        if ok == 0 {
            return Err(format!("SetTokenInformation(integrity) failed ({})", GetLastError()));
        }
        Ok(())
    }
}

/// The intermediate entry: `child_line` is the PRE-QUOTED Windows command line the
/// capture assembled. Restricts the current process, spawns the child, waits, exits
/// with the child's exit code — or exit code 3 with the reason on stderr.
pub fn restricted_child_main(child_line: &str) -> i32 {
    // Compilers keep their environment; submitted programs receive only runtime paths.
    for (key, _) in std::env::vars_os() {
        if !runtime_environment_key(&key.to_string_lossy()) { std::env::remove_var(key); }
    }
    if let Err(e) = self_restrict() {
        eprintln!("delcc restricted child: {e}");
        return 3;
    }
    unsafe {
        use windows_sys::Win32::System::Threading::STARTUPINFOW;
        use windows_sys::Win32::System::Threading::PROCESS_INFORMATION;
        // pass #160: the intermediate's OWN std handles (the capture's pipes, or the
        // NUL device for the streams nobody piped) are passed to the child EXPLICITLY
        // — this is a windows-subsystem process; without STARTF_USESTDHANDLES the
        // child's std handles are NULL and its output vanishes.
        let std_in = ensure_stream(GetStdHandle(STD_INPUT_HANDLE), GENERIC_READ);
        let std_out = ensure_stream(GetStdHandle(STD_OUTPUT_HANDLE), GENERIC_WRITE);
        let std_err = ensure_stream(GetStdHandle(STD_ERROR_HANDLE), GENERIC_WRITE);
        let mut line_w = wide(child_line);
        let mut si: STARTUPINFOW = std::mem::zeroed();
        si.cb = std::mem::size_of::<STARTUPINFOW>() as u32;
        si.dwFlags = STARTF_USESTDHANDLES;
        si.hStdInput = std_in;
        si.hStdOutput = std_out;
        si.hStdError = std_err;
        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
        // bInheritHandles: the child inherits this process's std handles (the
        // capture's pipes) AND its restricted token.
        if CreateProcessW(
            std::ptr::null_mut(),
            line_w.as_mut_ptr(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            1,
            0,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &si,
            &mut pi,
        ) == 0
        {
            eprintln!("delcc restricted child: CreateProcessW failed ({})", GetLastError());
            return 3;
        }
        CloseHandle(pi.hThread);
        WaitForSingleObject(pi.hProcess, INFINITE);
        let mut code: u32 = 0;
        GetExitCodeProcess(pi.hProcess, &mut code);
        CloseHandle(pi.hProcess);
        code as i32
    }
}

fn runtime_environment_key(key: &str) -> bool {
    matches!(key.to_ascii_uppercase().as_str(),
        "SYSTEMROOT" | "WINDIR" | "SYSTEMDRIVE" | "PATH" | "PATHEXT"
        | "TEMP" | "TMP" | "COMSPEC" | "USERPROFILE" | "HOMEDRIVE" | "HOMEPATH"
        | "APPDATA" | "LOCALAPPDATA" | "JAVA_HOME" | "GOROOT" | "GOPATH"
        | "RUSTUP_HOME" | "CARGO_HOME")
}

/// pass #186: creates `path` with a LOW mandatory label AT CREATION TIME — the
/// documented no-privilege path. A no-write-up label assigned at object creation
/// needs no SeSecurityPrivilege; the post-creation SetNamedSecurityInfoW route
/// this replaces failed with ERROR_NO_TOKEN (1008) for any normal process —
/// the #182 fix's own bug, caught by the containment test (the wave-16 P1).
/// FAIL-CLOSED (the W11-02 doctrine): an already-existing dir is refused (it
/// cannot be proven labeled), never reused.
pub fn create_dir_low(path: &std::path::Path) -> Result<(), String> { create_dir_labeled(path,"S:(ML;;NW;;;LW)") }
// Only disposable file-I/O directories propagate LOW to the fixtures
// created by the parent. The build cache keeps its original label.
pub fn create_case_dir_low(path: &std::path::Path) -> Result<(), String> {
    create_dir_labeled(path, "S:(ML;OI;NW;;;LW)")
}

fn create_dir_labeled(path:&std::path::Path,label:&str)->Result<(),String> {
    use windows_sys::Win32::Security::Authorization::ConvertStringSecurityDescriptorToSecurityDescriptorW;
    use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
    use windows_sys::Win32::Storage::FileSystem::CreateDirectoryW;
    unsafe {
        let mut sddl_w = wide(label);
        let mut sd: *mut std::ffi::c_void = std::ptr::null_mut();
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl_w.as_mut_ptr(), 1, &mut sd, std::ptr::null_mut(),
        ) == 0 { return Err(format!("ConvertStringSecurityDescriptor failed ({})", GetLastError())); }
        let mut sa: SECURITY_ATTRIBUTES = std::mem::zeroed();
        sa.nLength = std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32;
        sa.lpSecurityDescriptor = sd;
        let mut path_w = wide(&path.to_string_lossy());
        let ok = CreateDirectoryW(path_w.as_mut_ptr(), &sa);
        let err = GetLastError();
        LocalFree(sd as _);
        if ok == 0 {
            if err == 183 { return Err("the session dir already exists and its label cannot be proven".into()); }
            return Err(format!("CreateDirectoryW failed ({err})"));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_process_token_grants_the_adjust_rights() {
        // pass #160: the self-restrict path's prerequisites — the process token
        // must open with the adjust rights the three steps need. The steps
        // themselves are verified live (the run path exercises them on every run);
        // lowering YOUR OWN token is unprivileged, but the test process shares its
        // token with the whole test binary, so the test only proves the open.
        unsafe {
            let mut token: HANDLE = std::ptr::null_mut();
            assert_ne!(
                OpenProcessToken(
                    GetCurrentProcess(),
                    TOKEN_ADJUST_PRIVILEGES | TOKEN_ADJUST_GROUPS | TOKEN_ADJUST_SESSIONID
                        | TOKEN_ADJUST_DEFAULT | TOKEN_QUERY | TOKEN_WRITE,
                    &mut token,
                ),
                0
            );
            CloseHandle(token);
        }
    }
}

#[cfg(all(test, windows))]
mod sandbox_label_tests {
    use super::*;

    fn current_integrity_rid()->u32 {
        use windows_sys::Win32::Security::{GetTokenInformation,GetSidSubAuthority,GetSidSubAuthorityCount};
        unsafe {
            let mut token:HANDLE=std::ptr::null_mut();
            assert_ne!(OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY,&mut token),0);
            let mut bytes=0;
            let _=GetTokenInformation(token,TokenIntegrityLevel,std::ptr::null_mut(),0,&mut bytes);
            let mut buffer=vec![0usize;(bytes as usize).div_ceil(std::mem::size_of::<usize>())];
            assert_ne!(GetTokenInformation(token,TokenIntegrityLevel,buffer.as_mut_ptr().cast(),bytes,&mut bytes),0);
            let label=&*buffer.as_ptr().cast::<TOKEN_MANDATORY_LABEL>();
            let count=*GetSidSubAuthorityCount(label.Label.Sid);
            let rid=*GetSidSubAuthority(label.Label.Sid,u32::from(count-1));
            CloseHandle(token);rid
        }
    }
    fn token_privileges(token: HANDLE) -> Vec<(u32, i32, u32)> {
        unsafe {
            let mut bytes = 0;
            let _ = GetTokenInformation(token, TokenPrivileges, std::ptr::null_mut(), 0, &mut bytes);
            let offset = std::mem::offset_of!(TOKEN_PRIVILEGES, Privileges);
            assert!(bytes as usize >= offset);
            let mut buffer = vec![0usize; (bytes as usize).div_ceil(std::mem::size_of::<usize>())];
            assert_ne!(GetTokenInformation(token, TokenPrivileges, buffer.as_mut_ptr().cast(), bytes, &mut bytes), 0);
            let list = buffer.as_ptr().cast::<TOKEN_PRIVILEGES>();
            assert!(bytes as usize >= offset);
            let count = (*list).PrivilegeCount as usize;
            assert!(count <= (bytes as usize - offset) / std::mem::size_of::<LUID_AND_ATTRIBUTES>());
            let entries = std::slice::from_raw_parts(
                std::ptr::addr_of!((*list).Privileges).cast::<LUID_AND_ATTRIBUTES>(), count,
            );
            entries.iter().map(|p| (p.Luid.LowPart, p.Luid.HighPart, p.Attributes)).collect()
        }
    }
    fn enabled_privileges(token: HANDLE) -> Vec<(u32, i32)> {
        token_privileges(token).into_iter().filter(|p| p.2 & SE_PRIVILEGE_ENABLED != 0)
            .map(|p| (p.0, p.1)).collect()
    }
    fn traversal_id() -> (u32, i32) {
        unsafe {
            let mut id: LUID = std::mem::zeroed();
            assert_ne!(LookupPrivilegeValueW(std::ptr::null(), wide("SeChangeNotifyPrivilege").as_ptr(), &mut id), 0);
            (id.LowPart, id.HighPart)
        }
    }
    fn adjust_fixture_privilege(token: HANDLE, id: (u32, i32), attributes: u32) {
        let update = TOKEN_PRIVILEGES {
            PrivilegeCount: 1,
            Privileges: [LUID_AND_ATTRIBUTES { Luid: LUID { LowPart: id.0, HighPart: id.1 }, Attributes: attributes }],
        };
        unsafe {
            assert_ne!(AdjustTokenPrivileges(token, 0, &update, 0, std::ptr::null_mut(), std::ptr::null_mut()), 0);
            assert_ne!(GetLastError(), ERROR_NOT_ALL_ASSIGNED, "fixture only adjusts an already-held privilege");
        }
    }
    #[test]
    fn privilege_filter_removes_everything_except_existing_enabled_traversal() {
        use windows_sys::Win32::Security::{DuplicateTokenEx, SecurityImpersonation, TokenPrimary, TOKEN_DUPLICATE, SE_PRIVILEGE_REMOVED};
        unsafe {
            let mut source: HANDLE = std::ptr::null_mut();
            assert_ne!(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY | TOKEN_DUPLICATE, &mut source), 0);
            let traversal = traversal_id();
            let held = token_privileges(source);
            let has_traversal = held.iter().any(|p| (p.0, p.1) == traversal);
            let expected: Vec<_> = enabled_privileges(source).into_iter().filter(|id| *id == traversal).collect();
            for traversal_state in ["unchanged", "disabled", "removed"] {
                let mut duplicate: HANDLE = std::ptr::null_mut();
                assert_ne!(DuplicateTokenEx(source, TOKEN_QUERY | TOKEN_ADJUST_PRIVILEGES,
                    std::ptr::null(), SecurityImpersonation, TokenPrimary, &mut duplicate), 0);
                if has_traversal && traversal_state != "unchanged" {
                    adjust_fixture_privilege(duplicate, traversal,
                        if traversal_state == "removed" { SE_PRIVILEGE_REMOVED } else { 0 });
                }
                if traversal_state == "removed" {
                    assert!(!token_privileges(duplicate).iter().any(|p| (p.0, p.1) == traversal),
                        "the absence fixture must remove traversal, not merely disable it");
                }
                let filtered = remove_untrusted_privileges(duplicate);
                let actual = enabled_privileges(duplicate);
                let actual_token = token_privileges(duplicate);
                let traversal_retained = actual_token.iter().any(|p| (p.0, p.1) == traversal);
                CloseHandle(duplicate);
                filtered.expect("filter duplicated token without changing the test runner");
                let expected_traversal = traversal_state == "unchanged" && expected.contains(&traversal);
                let expected_token = if expected_traversal { vec![traversal] } else { vec![] };
                assert_eq!(actual, if expected_traversal { vec![traversal] } else { vec![] });
                assert_eq!(traversal_retained, expected_traversal,
                    "only already-enabled traversal may remain in the token");
                assert_eq!(actual_token.iter().map(|p| (p.0, p.1)).collect::<Vec<_>>(), expected_token,
                    "the complete privilege list must contain only enabled traversal, or be empty");
            }
            // A normal desktop/CI token holds non-traversal privileges that are
            // initially disabled. Explicitly enable one on a duplicate so this
            // check cannot pass solely because traversal was the only enabled one.
            let other = held.iter().find(|p| (p.0, p.1) != traversal)
                .map(|p| (p.0, p.1)).expect("desktop test token must hold another privilege for the disabling control");
            let mut duplicate: HANDLE = std::ptr::null_mut();
            assert_ne!(DuplicateTokenEx(source, TOKEN_QUERY | TOKEN_ADJUST_PRIVILEGES,
                std::ptr::null(), SecurityImpersonation, TokenPrimary, &mut duplicate), 0);
            adjust_fixture_privilege(duplicate, other, SE_PRIVILEGE_ENABLED);
            assert!(enabled_privileges(duplicate).contains(&other), "non-traversal negative control is enabled first");
            let filtered = remove_untrusted_privileges(duplicate);
            let actual = enabled_privileges(duplicate);
            CloseHandle(source);
            filtered.expect("filter explicitly enabled non-traversal privilege");
            assert_eq!(actual, expected);
            assert_eq!(token_privileges(duplicate).iter().map(|p| (p.0, p.1)).collect::<Vec<_>>(), expected,
                "the complete list excludes the deliberately enabled privilege and every other privilege");
            let restore = TOKEN_PRIVILEGES {
                PrivilegeCount: 1,
                Privileges: [LUID_AND_ATTRIBUTES {
                    Luid: LUID { LowPart: other.0, HighPart: other.1 },
                    Attributes: SE_PRIVILEGE_ENABLED,
                }],
            };
            SetLastError(0);
            let adjusted = AdjustTokenPrivileges(duplicate, 0, &restore, 0, std::ptr::null_mut(), std::ptr::null_mut());
            let restore_error = GetLastError();
            assert_ne!(adjusted, 0, "AdjustTokenPrivileges reports missing entries through GetLastError");
            assert_eq!(restore_error, ERROR_NOT_ALL_ASSIGNED,
                "a removed privilege cannot be re-enabled in the child token");
            assert!(!token_privileges(duplicate).iter().any(|p| (p.0, p.1) == other),
                "a failed restore must leave the privilege absent");
            CloseHandle(duplicate);
        }
    }

    #[test]
    #[ignore = "isolated LOW-token fixture; invoked only by low_child_cannot_write_medium_target"]
    fn low_token_write_fixture() {
        let low=std::path::PathBuf::from(std::env::var_os("DELCC_MIC_LOW").expect("fixture-only environment"));
        let medium=std::path::PathBuf::from(std::env::var_os("DELCC_MIC_MEDIUM").unwrap());
        std::fs::write(low.join("started.txt"),b"helper entered before restriction").unwrap();
        let executable = std::env::current_exe().unwrap();
        let expected_privileges = unsafe {
            let mut token: HANDLE = std::ptr::null_mut();
            assert_ne!(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token), 0);
            let traversal = traversal_id();
            let enabled: Vec<_> = enabled_privileges(token).into_iter().filter(|id| *id == traversal).collect();
            CloseHandle(token);
            enabled
        };
        let expected_path = (!expected_privileges.is_empty())
            .then(|| std::fs::canonicalize(&executable).expect("enabled-traversal baseline resolves"));
        self_restrict().expect("production self-restriction");
        unsafe {
            let mut token: HANDLE = std::ptr::null_mut();
            assert_ne!(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token), 0);
            let actual = enabled_privileges(token);
            CloseHandle(token);
            assert_eq!(actual, expected_privileges, "only the caller's enabled traversal privilege remains");
        }
        let path_check = if let Some(expected_path) = expected_path {
            assert_eq!(std::fs::canonicalize(&executable).expect("LOW child with preserved traversal resolves executable paths"), expected_path);
            "passed"
        } else {
            "skipped_no_enabled_traversal"
        };
        eprintln!("MIC executable path check: {path_check}");
        let rid=current_integrity_rid();
        eprintln!("MIC helper after restriction: integrity_rid={rid}; LOW target={}; Medium target={}",low.display(),medium.display());
        assert_eq!(rid,4096,"helper must actually have LOW integrity");
        std::fs::write(low.join("integrity.txt"),rid.to_string()).unwrap();
        std::fs::write(low.join("allowed.txt"),b"LOW write succeeds").unwrap();
        let error=std::fs::write(medium.join("denied.txt"),b"must not publish").unwrap_err();
        assert_eq!(error.kind(),std::io::ErrorKind::PermissionDenied);
        std::fs::write(low.join("result.txt"),format!("low=4096 low_write=true medium_write_denied=true path_check={path_check} privileges_verified=true")).unwrap();
    }
    #[test]
    fn low_child_cannot_write_medium_target() {
        use std::process::Stdio;
        let base=std::env::temp_dir().join(format!("delcc-mic-negative-{}",std::process::id()));
        let _=std::fs::remove_dir_all(&base);std::fs::create_dir_all(&base).unwrap();
        let low=base.join("low");let medium=base.join("medium");
        create_dir_low(&low).expect("LOW target creation");
        create_dir_labeled(&medium,"S:(ML;;NW;;;ME)").expect("Medium target creation");
        std::fs::write(medium.join("control.txt"),b"unrestricted control can write").unwrap();
        let exe=std::env::current_exe().unwrap();
        // Preopened diagnostics survive the child's token lowering. A fixture that
        // never reaches the LOW write must expose its launch/restriction failure.
        let log_path=base.join("helper.log");
        let log=std::fs::OpenOptions::new().create_new(true).append(true).open(&log_path).unwrap();
        // Record the inherited discretionary permissions and the actual mandatory
        // labels before interpreting a denied write as MIC enforcement.
        let mut labels=crate::cph::new_cmd("icacls");
        labels.arg(&base).arg("/t").stdin(Stdio::null())
            .stdout(Stdio::from(log.try_clone().unwrap())).stderr(Stdio::from(log.try_clone().unwrap()));
        let labels_status=crate::process::status(&mut labels,std::time::Duration::from_secs(3)).expect("bounded MIC label diagnostics");
        assert!(labels_status.success(),"icacls must read the fixture's labels and access preconditions");
        let mut cmd=crate::cph::new_cmd(exe.to_str().unwrap());
        cmd.args(["--exact","restrict::sandbox_label_tests::low_token_write_fixture","--ignored","--nocapture"])
            .env("DELCC_MIC_LOW",&low).env("DELCC_MIC_MEDIUM",&medium)
            .stdin(Stdio::null()).stdout(Stdio::from(log.try_clone().unwrap())).stderr(Stdio::from(log));
        let (mut child,job)=crate::cph::spawn_tracked_suspended(&mut cmd,None).expect("isolated MIC helper starts contained");
        let status=child.wait_for(std::time::Duration::from_secs(10));
        if let Some(job)=job { let _=job.terminate();drop(job); }
        let observed=std::fs::read_to_string(low.join("result.txt")).unwrap_or_default();
        let rid=std::fs::read_to_string(low.join("integrity.txt")).unwrap_or_default();
        let entered=low.join("started.txt").is_file();
        let diagnostic=std::fs::read_to_string(&log_path).unwrap_or_default();
        let _=std::fs::remove_dir_all(&base);
        let status=status.expect("bounded MIC helper exit");
        assert!(status.success(),"MIC helper failed: {status}; entered={entered}, observed integrity={rid}, result={observed}; diagnostic={diagnostic}");
        let path_check = unsafe {
            let mut token: HANDLE = std::ptr::null_mut();
            assert_ne!(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token), 0);
            let enabled = enabled_privileges(token).contains(&traversal_id());
            CloseHandle(token);
            if enabled { "passed" } else { "skipped_no_enabled_traversal" }
        };
        assert_eq!(observed,format!("low=4096 low_write=true medium_write_denied=true path_check={path_check} privileges_verified=true"));
    }

    /// pass #186 (the wave-16 P1): the LABEL-EXISTENCE test — create_dir_low must
    /// actually install the no-write-up mandatory label, proven by the icacls
    /// read-back (the system tool reads the label without elevation). The wave-10
    /// class of silent failure (the labeling half never worked from #159 to #182)
    /// becomes a test failure instead of quiet degradation. Note: the write-up
    /// ENFORCEMENT is kernel-policy-dependent and is exercised live by every run;
    /// what this test pins is that the label INSTALLS.
    #[test]
    fn the_session_corner_carries_its_low_label() {
        let base = std::env::temp_dir().join(format!("delcc-label-test-{}", std::process::id()));
        let corner = base.join("corner");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).expect("mkdir base");
        if let Err(e) = create_dir_low(&corner) {
            panic!("creating the labeled corner failed: {e}");
        }
        let out = std::process::Command::new("icacls")
            .arg(&corner)
            .output()
            .expect("icacls");
        let _ = std::fs::remove_dir_all(&base);
        let text = String::from_utf8_lossy(&out.stdout).to_lowercase();
        assert!(
            text.contains("mandatory label") && text.contains("low mandatory level"),
            "the corner must carry the LOW mandatory label (the icacls read-back); got:
{}",
            text.trim()
        );
    }
}
