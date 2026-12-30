use super::*;

#[test]
fn public_site_fetch_is_limited_to_normalized_profiles() {
    let base = "https://oj.tmathcoding.vn";
    assert!(public_profile_url(base, "/user/alice/").is_ok());
    for path in ["/%2e%2e/%2e%2e/admin/", "/user/%2e%2e/admin/", "/admin/", "//evil.invalid/user/alice", "/user/alice/?next=x", "/user/"] {
        assert!(public_profile_url(base, path).is_err(), "{path}");
    }
}

fn u(s: &str) -> reqwest::Url {
    s.parse().unwrap()
}

#[test]
fn window_stream_cleanup_preserves_other_owners_and_pending_notifications() {
    let a=std::sync::Arc::new(tokio::sync::Notify::new());
    let b=std::sync::Arc::new(tokio::sync::Notify::new());
    let mut registry=std::collections::HashMap::new();
    registry.insert(1,NativeStreamOwner {window:"destroyed".into(),notify:a.clone()});
    registry.insert(2,NativeStreamOwner {window:"live".into(),notify:b});
    let stopped=remove_owned_streams(&mut registry,"destroyed");
    assert_eq!(stopped.len(),1);assert!(std::sync::Arc::ptr_eq(&stopped[0],&a));
    assert!(!registry.contains_key(&1));assert!(registry.contains_key(&2));
    assert!(remove_owned_streams(&mut registry,"destroyed").is_empty());
}

#[test]
fn asset_client_cache_hits_and_publication_obey_the_shared_deadline() {
    let now = tokio::time::Instant::now();
    let deadline = now + std::time::Duration::from_secs(5);
    let expired = now;
    let client = reqwest::Client::builder().build().unwrap();
    let mut cache = HashMap::new();

    assert!(cached_asset_client(&cache, "images.example:443", deadline, now).unwrap().is_none());
    assert!(publish_asset_client(&mut cache, "images.example:443".into(), client.clone(), expired, now).is_err());
    assert!(cache.is_empty(), "expired construction cannot publish into the shared cache");

    publish_asset_client(&mut cache, "images.example:443".into(), client, deadline, now).unwrap();
    assert!(cached_asset_client(&cache, "images.example:443", deadline, now).unwrap().is_some());
    assert!(cached_asset_client(&cache, "images.example:443", expired, now).is_err(), "a cache hit cannot bypass an expired deadline");
    assert!(asset_deadline_live_at(deadline, now).is_ok());
    assert!(asset_deadline_live_at(deadline, deadline).is_err());
}

#[tokio::test]
async fn pinned_client_pipeline_refuses_expired_literals_hits_and_builds() {
    use std::sync::atomic::{AtomicBool, Ordering};
    let now = tokio::time::Instant::now();
    let deadline = now + std::time::Duration::from_secs(5);
    let clients = Mutex::new(HashMap::new());
    let literal = u("https://8.8.8.8/image.png");
    assert!(pinned_client_with(&literal, now, &clients, &|| now, &|| panic!("expired literal must not build")).await.is_err());
    assert!(clients.lock().unwrap().is_empty());

    let expired = AtomicBool::new(false);
    let clock = || if expired.load(Ordering::SeqCst) { deadline } else { now };
    let build_barrier = || expired.store(true, Ordering::SeqCst);
    assert!(pinned_client_with(&literal, deadline, &clients, &clock, &build_barrier).await.is_err());
    assert!(clients.lock().unwrap().is_empty(), "construction completing after expiry cannot publish");

    pinned_client_with(&literal, deadline, &clients, &|| now, &|| {}).await.unwrap();
    assert_eq!(clients.lock().unwrap().len(), 1);
    pinned_client_with(&literal, deadline, &clients, &|| now, &|| panic!("a live cache hit reuses its client")).await.unwrap();
    assert!(pinned_client_with(&literal, now, &clients, &|| now, &|| panic!("expired hit must not build")).await.is_err());
    assert_eq!(clients.lock().unwrap().len(), 1, "expired work does not mutate an existing cache");
}

#[test]
fn pinned_client_rechecks_expiry_after_cache_lock_wait() {
    use std::sync::{Arc, atomic::{AtomicBool, Ordering}};
    let now = tokio::time::Instant::now();
    let deadline = now + std::time::Duration::from_secs(5);
    let clients = Arc::new(Mutex::new(HashMap::new()));
    let held = clients.lock().unwrap();
    let expired = Arc::new(AtomicBool::new(false));
    let worker_clients = clients.clone();
    let worker_expired = expired.clone();
    let (entered, waiting) = std::sync::mpsc::channel();
    let worker = std::thread::spawn(move || {
        let clock = || {
            let _ = entered.send(());
            if worker_expired.load(Ordering::SeqCst) { deadline } else { now }
        };
        tauri::async_runtime::block_on(pinned_client_with(&u("https://8.8.8.8/image.png"), deadline, &worker_clients, &clock, &|| panic!("expired lock waiter must not build")))
    });
    waiting.recv_timeout(std::time::Duration::from_secs(2)).unwrap();
    expired.store(true, Ordering::SeqCst);
    drop(held);
    assert!(worker.join().unwrap().is_err());
    assert!(clients.lock().unwrap().is_empty());
}

#[test]
fn canonical_api_scope_requires_a_segment_boundary() {
    for path in ["/%2e%2e/v30/x","/%2e%2e/v3extra/x","/../v30/x","not-a-path"] { assert!(api_request_url(path).is_err(),"{path}"); }
    assert_eq!(api_request_url("/problems?q=..").unwrap().path(),"/api/v3/problems");
}
#[test]
fn ipv6_embedded_prefixes_are_explicit() {
    for ip in ["::ffff:0:127.0.0.1","::ffff:127.0.0.1","::127.0.0.1","::1234:127.0.0.1","64:ff9b:1::7f00:1"] { assert!(!is_public_ip(ip.parse().unwrap()),"{ip}"); }
    for ip in ["::ffff:0:8.8.8.8","::ffff:8.8.8.8","::8.8.8.8","2001:4860:4860::8888"] { assert!(is_public_ip(ip.parse().unwrap()),"{ip}"); }
}
#[tokio::test]
async fn dns_timeout_retains_worker_permit_until_lookup_really_finishes() {
    let slots=std::sync::Arc::new(tokio::sync::Semaphore::new(1));
    let (release,wait)=std::sync::mpsc::channel();
    let deadline=tokio::time::Instant::now()+std::time::Duration::from_millis(40);
    let result=bounded_resolve(deadline,slots.clone(),move || { let _=wait.recv(); Ok(Vec::new()) }).await;
    assert!(result.unwrap_err().contains("TIMEOUT"));
    assert_eq!(slots.available_permits(),0,"timing out does not release an in-flight OS lookup's capacity");
    release.send(()).unwrap();
    for _ in 0..100 { if slots.available_permits()==1 {return;} tokio::time::sleep(std::time::Duration::from_millis(5)).await; }
    panic!("resolver permit was not released after actual completion");
}

#[test]
fn version_compare_handles_delcc_and_tag_spellings() {
    // pass #134 (the update dot): the release tag and the package version spell
    // versions differently — the comparison must read both and stay honest on junk.
    assert!(version_gt("v0.3.37a-alpha", "0.3.36-alpha"));
    assert!(version_gt("v1.0.0", "0.99.99"));
    assert!(!version_gt("v0.3.36a-alpha", "0.3.36-alpha"), "same triple = no update");
    assert!(!version_gt("v0.3.35a-alpha", "0.3.36-alpha"));
    assert!(!version_gt("v0.3.36b-alpha", "0.3.36-alpha"), "the alpha suffix never compares");
    assert!(!version_gt("", "0.3.36-alpha"), "unparseable candidate never claims an update");
    assert!(!version_gt("v0.3.37a-alpha", ""), "unparseable current never claims an update");
    assert_eq!(version_triple("v0.3.31a-alpha"), Some((0, 3, 31)));
    assert_eq!(version_triple("0.3.36-alpha"), Some((0, 3, 36)));
}

#[test]
fn update_check_malformed_metadata_is_unknown_not_up_to_date() {
    // pass #141 (wave-8 W8-L04): the tri-state. An empty tag (an empty releases
    // array, a missing tag_name) or an unparseable version used to encode as
    // update_available:false — the frontend then painted "Up to date" over a
    // malformed feed. null = no usable evidence; the frontend shows the neutral dot.
    assert_eq!(update_available_value("", "0.3.44"), serde_json::Value::Null);
    assert_eq!(update_available_value("not-a-version", "0.3.44"), serde_json::Value::Null);
    assert_eq!(update_available_value("v0.3.45a-alpha", "garbage"), serde_json::Value::Null);
    assert_eq!(update_available_value("v0.3.45a-alpha", "0.3.44-alpha"), serde_json::Value::Bool(true));
    assert_eq!(update_available_value("v0.3.44a-alpha", "0.3.44-alpha"), serde_json::Value::Bool(false));
    assert_eq!(update_available_value("v0.3.43a-alpha", "0.3.44-alpha"), serde_json::Value::Bool(false));
}

#[test]
fn redirect_hops_ride_the_full_gate() {
    // pass #142 (wave-8 W8-04): every hop resolves and re-validates — the unit gate
    // here pins the string-level half (the resolved-IP half runs in pinned_client,
    // which the hop loop calls for the target host too). The wave-8 payload shape:
    // a public attacker server redirecting to private infrastructure must refuse.
    let start: reqwest::Url = "https://images.example.com/a.png".parse().unwrap();
    // a relative Location resolves against the current URL (the common shape)
    let next = redirect_target(&start, "/b.png").expect("relative hop passes");
    assert_eq!(next.as_str(), "https://images.example.com/b.png");
    // non-https hops are refused outright
    let e = redirect_target(&start, "http://images.example.com/b.png").unwrap_err();
    assert!(e.contains("non-https"), "{e}");
    // a hop to a private-address literal is refused
    let e = redirect_target(&start, "https://192.168.1.10/x").unwrap_err();
    assert!(e.contains("non-public"), "{e}");
    // a hop to a loopback literal is refused
    assert!(redirect_target(&start, "https://127.0.0.1/x").is_err());
    // the trailing-dot localhost form (the wave-8 evasion shape) is refused
    assert!(redirect_target(&start, "https://localhost./x").is_err());
    assert!(!public_https_host(&"https://localhost./x".parse().unwrap()));
    assert!(public_https_host(&"https://images.example.com/x".parse().unwrap()));
}

#[test]
fn open_url_gate_rejects_what_the_parser_normalizes() {
    // pass #136 (wave-5 H1): the audit's exact payload — the WHATWG parser keeps
    // `github.com` as the host (allowlist PASSES on the parsed copy) while the RAW
    // string carries the quote that would close start's argument and split the
    // command. The gate must run on the raw string and reject it.
    let payload = "https://github.com/a\" & calc.exe & \"b";
    let parsed = reqwest::Url::parse(payload).unwrap();
    assert_eq!(parsed.host_str(), Some("github.com"), "the audit's premise: the host allowlist would pass this");
    assert!(open_url_has_hostile_chars(payload), "the raw string carries the quote");
    // the same URL, percent-encoded — the form the parser normalizes TO — is inert
    // and must pass (a plain %XX is legal; it is cmd that is gone, not percent).
    assert!(!open_url_has_hostile_chars(parsed.as_str()), "the canonical percent-encoded form passes");
    // control characters are refused in the raw string too
    assert!(open_url_has_hostile_chars("https://github.com/\u{1f}"));
    assert!(open_url_has_hostile_chars("https://github.com/a\u{7f}b"));
    assert!(open_url_has_hostile_chars("https://github.com/a\nb"));
    // clean URLs — including the real call sites' shapes — pass untouched
    assert!(!open_url_has_hostile_chars("https://accounts.google.com/o/oauth2/v2/auth?client_id=x&redirect_uri=y&response_type=code"));
    assert!(!open_url_has_hostile_chars("https://github.com/afalseskybroken/delcc/releases"));
    assert!(!open_url_has_hostile_chars("https://downloads.tmathcoding.vn/releases/1.1.0-pilot-1/TMATH-Code-Client_1.1.0_windows-x64.exe"));
}

#[test]
fn v4_special_ranges_are_not_public() {
    for ip in ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.16.0.9", "169.254.9.9",
        "0.0.0.0", "100.64.0.1", "192.0.2.9", "198.18.0.5", "255.255.255.255",
        "224.0.0.1", "239.255.255.250", "240.0.0.1", "192.0.0.9",
        "198.51.100.7", "203.0.113.9"] {
        let ip: std::net::Ipv4Addr = ip.parse().unwrap();
        assert!(!is_public_v4(ip), "{ip}");
    }
    assert!(is_public_v4("8.8.8.8".parse().unwrap()));
    assert!(is_public_v4("93.184.216.34".parse().unwrap()));
}

#[test]
fn v6_locals_are_not_public_and_mapped_v4_unwraps() {
    for ip in ["::1", "::", "fc00::1", "fe80::1", "fec0::9", "ff02::1",
        "2001:db8::9", "2001:2::ac1"] {
        assert!(!is_public_v6(ip.parse().unwrap()), "{ip}");
    }
    assert!(is_public_v6("2001:4860:4860::8888".parse().unwrap()));
    // IPv4-mapped: std's raw v6 checks let 127.0.0.1 through — the unwrap must not.
    assert!(!is_public_ip("::ffff:127.0.0.1".parse().unwrap()));
    assert!(!is_public_ip("::ffff:192.168.0.9".parse().unwrap()));
    assert!(is_public_ip("::ffff:8.8.8.8".parse().unwrap()));
    // pass #164 (W11-L15): the translation forms are judged by their EMBEDDED v4.
    assert!(!is_public_ip("2002:0a00:0001::1".parse().unwrap())); // 6to4 wrapping 10.0.0.1
    assert!(!is_public_ip("64:ff9b::7f00:1".parse().unwrap()));   // NAT64 wrapping 127.0.0.1
    assert!(!is_public_ip("::7f00:1".parse().unwrap()));          // deprecated IPv4-compatible 127.0.0.1
    assert!(is_public_ip("2002:0808:0808::1".parse().unwrap()));  // 6to4 wrapping 8.8.8.8 — allowed
    assert!(is_public_ip("64:ff9b::808:808".parse().unwrap()));   // NAT64 wrapping 8.8.8.8 — allowed
}

#[test]
fn public_https_host_gates_scheme_names_and_literals() {
    assert!(!public_https_host(&u("http://example.com/x")));
    for bad in ["https://127.0.0.1/x", "https://[::1]/x", "https://[::ffff:127.0.0.1]/x",
        "https://localhost/x", "https://a.localhost/x", "https://box.local/x",
        "https://svc.internal/x", "https://10.0.0.9/x", "https://192.168.1.9/x"] {
        assert!(!public_https_host(&u(bad)), "{bad}");
    }
    for good in ["https://example.com/x", "https://oj.tmathcoding.vn/api/v3",
        "https://8.8.8.8/img.png", "https://[2001:4860:4860::8888]/img.png"] {
        assert!(public_https_host(&u(good)), "{good}");
    }
}

#[test]
fn stream_path_validator_pins_the_documented_paths() {
    // pass #166 (wave-10 SSE-1/2): the two documented shapes only, the id segment
    // non-empty all-digit, no query smuggling, no dot-segments, and a length cap
    // (the token was capped at 4096 while the path was unbounded).
    assert!(is_documented_stream_path("/submissions/stream"));
    assert!(is_documented_stream_path("/participations/42/submissions/stream"));
    assert!(is_documented_stream_path("/participations/000123/submissions/stream"));
    assert!(!is_documented_stream_path("/participations/12a4/submissions/stream"), "non-digit id");
    assert!(!is_documented_stream_path("/participations/-1/submissions/stream"), "signed id");
    assert!(!is_documented_stream_path("/participations//submissions/stream"), "empty id");
    assert!(!is_documented_stream_path("/submissions/stream?x=1"), "query suffix");
    assert!(!is_documented_stream_path("/participations/42/submissions/stream?x=1"), "query suffix");
    assert!(!is_documented_stream_path("/submissions/stream/"), "trailing slash");
    assert!(!is_documented_stream_path(""), "empty path");
    assert!(!is_documented_stream_path("/submissions/../stream"), "dot-segment");
    assert!(!is_documented_stream_path("/participations/../submissions/stream"), "dot-segment id");
    // prefix/suffix overlap: the old inline slice would have panicked here
    assert!(!is_documented_stream_path("/participations/submissions/stream"));
    let long_id = "9".repeat(300);
    assert!(!is_documented_stream_path(&format!("/participations/{long_id}/submissions/stream")), "over-long path");
    assert!(!is_documented_stream_path(&"a".repeat(MAX_STREAM_PATH_LEN + 1)), "the cap itself");
    assert_eq!(MAX_STREAMS, 4, "the concurrency bound is a small fixed number");
}
