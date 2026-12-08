// delcc — custom frontend shell. WebView hits oj.tmathcoding.vn/api/v3 directly.
// pass #55: windows-subsystem UNCONDITIONALLY (was release-only) - a debug build ran
// as a console-subsystem app, so the oracle carried a blank companion console window
// next to the app. Official ships the same way. The shell prints nothing to stdout.
#![windows_subsystem = "windows"]

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

mod fonts;
mod process;
#[cfg(windows)]
mod restrict;
mod cph;
mod debug;
mod secure;
use cph::{cph_compile, cph_detect, cph_run, cph_set_override, cph_stop, debug_start, debug_step, debug_stop, CphState};
use secure::{secure_del, secure_get, secure_put};

// pass #65: ONE shared client per process. Per-call builds paid a fresh TLS
// handshake + pool teardown on every request — the 10-30s polls and the 500-page
// rankings sweep all route through here. Builder failure is a dead TLS stack:
// fatal, so get_or_init panics instead of per-call Err strings.
fn http() -> &'static reqwest::Client {
    static HTTP: OnceLock<reqwest::Client> = OnceLock::new();
    HTTP.get_or_init(|| {
        reqwest::Client::builder()
            .http1_only()
            .user_agent(concat!("delcc/", env!("CARGO_PKG_VERSION")))
            // pass #78 (Sonnet S5): redirect policy made explicit — the pinned-host
            // posture. Same-host redirects (Django slash normalization etc.) follow,
            // bounded; anything that would land off the judge stops with the 3xx
            // response, so the caller sees the status honestly instead of a surprise
            // host receiving the request.
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                if attempt.previous().len() >= 3 {
                    return attempt.error("too many redirects");
                }
                match (attempt.url().scheme(), attempt.url().host_str()) {
                    ("https", Some("oj.tmathcoding.vn")) => attempt.follow(),
                    _ => attempt.stop(),
                }
            }))
            .build()
            .expect("delcc http client")
    })
}
// pass #129 (attack-surface P1): asset_fetch built a fresh reqwest client per call — a
// fresh TLS handshake + pool teardown for every About-pane image. Clients are cached per
// host; each still carries its resolve-pin, so a cache hit reuses the address that was
// verified public when the client was built and never re-resolves — a STRICTER posture
// than the old per-call re-resolve (the rebind window stays closed, the handshake cost
// drops to once per host). Map capped at 16 hosts; overflow clears it (About panes touch
// a handful of hosts at most).
fn asset_clients() -> &'static Mutex<HashMap<String, reqwest::Client>> {
    static CACHE: OnceLock<Mutex<HashMap<String, reqwest::Client>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn asset_deadline_live_at(deadline: tokio::time::Instant, now: tokio::time::Instant) -> Result<(), String> {
    if now >= deadline { Err("ASSET_FETCH_TIMEOUT".into()) } else { Ok(()) }
}

fn cached_asset_client(cache: &HashMap<String, reqwest::Client>, key: &str, deadline: tokio::time::Instant, now: tokio::time::Instant) -> Result<Option<reqwest::Client>, String> {
    asset_deadline_live_at(deadline, now)?;
    Ok(cache.get(key).cloned())
}

fn publish_asset_client(cache: &mut HashMap<String, reqwest::Client>, key: String, client: reqwest::Client, deadline: tokio::time::Instant, now: tokio::time::Instant) -> Result<(), String> {
    asset_deadline_live_at(deadline, now)?;
    if cache.len() >= 16 { cache.clear(); }
    cache.insert(key, client);
    Ok(())
}

// pass #129 (attack-surface A6): every other byte path in the tree is capped (asset_fetch
// 2 MiB, worker 1 MiB/stream, debug snapshot 64 KiB, secure store 256 KiB) — site_fetch and
// api_fetch were the two widest doors without a bound. The judge is the trusted origin, but
// a hostile-or-broken response (or a redirect loop inside the allowed host) must not grow
// RSS without limit. 8 MiB sits far above any real judge page (list/rankings pages are tens
// of KB) and errors honestly at the cap. Chunk-streamed (content-length checked first, the
// running size checked per chunk — chunked encoding has no length header to pre-check);
// UTF-8 lossy matches reqwest text()'s default-charset behavior for the judge's UTF-8.
const BODY_CAP: usize = 8 * 1024 * 1024;
// pass #141 (wave-8 W8-01): the shared byte-cap pair — read_capped_text's streaming
// pattern generalized so asset_fetch's 2 MiB image cap rides the same mechanism. The
// body is consumed as CHUNKS and rejected the moment it would cross the cap: a
// chunked/unknown-length server used to get bytes().await to allocate the COMPLETE
// response before the cap ran (the advertised cap did not stop the allocation). The
// Content-Length short-circuit stays, and every chunk is counted before it lands, so
// the worst-case allocation is cap + one chunk.
async fn read_capped_body(mut resp: reqwest::Response, cap: usize) -> Result<Vec<u8>, String> {
    if let Some(len) = resp.content_length() {
        if len as usize > cap { return Err(format!("TOO_LARGE {len}")); }
    }
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("body: {e}"))? {
        if buf.len() + chunk.len() > cap { return Err("TOO_LARGE".into()); }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}
async fn read_capped_text(resp: reqwest::Response) -> Result<String, String> {
    // chunked encoding has no length header to pre-check — the running size is checked per chunk
    Ok(String::from_utf8_lossy(&read_capped_body(resp, BODY_CAP).await?).into_owned())
}

// pass #18: same-origin HTML GET for the public site (avatar harvest). The webview
// fetch is CORS-blocked on profile pages; the shell talks, the page renders.
#[tauri::command]
async fn site_fetch(path: String) -> Result<String, String> {
    const BASE: &str = "https://oj.tmathcoding.vn";
    if !path.starts_with('/') || path.contains("..") { return Err("bad path".into()); }
    // pass #158 (wave-c C4c/L14): the guard validates the RAW string, but the URL layer
    // decodes percent-escapes (%2e%2e -> ..) and normalizes segments AFTER it — the
    // wave-11 auditor walked /%2e%2e/%2e%2e/admin/ straight past it. The CANONICALIZED
    // path is what gets validated too.
    if let Ok(u) = reqwest::Url::parse(&format!("{BASE}{path}")) {
        let canon = u.path();
        if canon.contains("..") || !canon.starts_with('/') { return Err("bad path".into()); }
    }
    let resp = http().get(format!("{BASE}{path}")).timeout(std::time::Duration::from_secs(15)).send().await.map_err(|e| format!("send: {e}"))?;
    let status = resp.status().as_u16();
    let text = read_capped_text(resp).await?;
    serde_json::to_string(&serde_json::json!({ "status": status, "body": text }))
        .map_err(|e| format!("encode: {e}"))
}
// pass #10: installed font families for the settings font picker
use fonts::fonts_list;

// pass #83 (He): profile-provided About images render again — fetched by the SHELL, not
// the webview (the CSP stays pinned; images enter the page as data: URLs). Isolation
// posture: https-only, image-only content types, 2 MiB cap streamed (#141, W8-01), 10 s
// timeout per hop, no cookies or tokens ever attached. The image host sees the viewer's
// IP (same as the official client). pass #96 (re-audit N2): the hostname is resolved
// ONCE, every resolved address is verified public, and the client is PINNED to that
// address — the connection can only hit the IP we verified, closing the classic rebind
// window (verify A, connect B). pass #142 (wave-8 W8-04): that gate now covers EVERY
// redirect hop — automatic redirect-following is OFF, and the fetch loop drives at most
// three hops, each through the exact same resolve → verify-all-addresses → pin
// procedure as the original host (the old shape string-checked a hop's hostname and let
// it resolve normally — a public attacker server could redirect to a name resolving
// into private infrastructure). Trailing-dot hostnames ("localhost.") normalize before
// the suffix checks. The command carries no credentials and caps the response, so the
// blast radius is one capped-size image fetch, never a token.
// pass #164 (wave-11 W11-L15): the classifier now also refuses the special-purpose
// ranges the wave-11 auditor enumerated. v4 adds multicast (224/4), reserved (240/4,
// includes the 255.255.255.255 broadcast std already caught), the IETF-protocol block
// (192.0.0.0/24) and the three documentation blocks (192.0.2.0/24 already present via
// the o[2]==2 test — kept explicit below with its siblings 198.51.100.0/24 and
// 203.0.113.0/24). v6 adds multicast (ff00::/8), the DEPRECATED site-local
// (fec0::/10 — distinct from the fe80::/10 link-local already refused), the
// documentation block (2001:db8::/32), the benchmarking block (2001:2::/48), and the
// two translation forms with embedded IPv4 — NAT64 (64:ff9b::/96) and 6to4
// (2002::/16) — judged by their embedded v4, plus the deprecated IPv4-compatible
// form (::a.b.c.d). Reachability through translators was never demonstrated; the
// classifier refusing them is defense-in-depth, fail-closed.
fn is_public_v4(ip: std::net::Ipv4Addr) -> bool {
    let o = ip.octets();
    !(ip.is_loopback() || ip.is_private() || ip.is_link_local() || ip.is_unspecified()
        || ip.is_broadcast() || o[0] == 0
        // CGNAT 100.64.0.0/10: second octet 64..=127. (The pre-#96 mask tested == 128,
        // which blocks 100.128/10 instead — caught by the #96 table test.)
        || (o[0] == 100 && (o[1] & 0xc0) == 64)
        || o[0] >= 224 // multicast (224/4) + reserved (240/4)
        || (o[0] == 192 && o[1] == 0 && o[2] == 0) // IETF protocol assignments
        || (o[0] == 192 && o[1] == 0 && o[2] == 2) // documentation TEST-NET-1
        || (o[0] == 198 && o[1] == 51 && o[2] == 100) // documentation TEST-NET-2
        || (o[0] == 203 && o[1] == 0 && o[2] == 113) // documentation TEST-NET-3
        || (o[0] == 198 && (o[1] & 0xfe) == 18))
}
fn is_public_v6(ip: std::net::Ipv6Addr) -> bool {
    let s = ip.segments();
    // NAT64 well-known prefix: the embedded v4 decides (last 4 bytes).
    if s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0 {
        let v4 = std::net::Ipv4Addr::new((s[6] >> 8) as u8, s[6] as u8, (s[7] >> 8) as u8, s[7] as u8);
        return is_public_v4(v4);
    }
    // 6to4 2002::/16: the embedded v4 decides (next 4 bytes).
    if s[0] == 0x2002 {
        let v4 = std::net::Ipv4Addr::new((s[1] >> 8) as u8, s[1] as u8, (s[2] >> 8) as u8, s[2] as u8);
        return is_public_v4(v4);
    }
    // Explicit IPv4-compatible /96 and IPv4-translated /96 prefixes.
    // Mapped IPv4 is unwrapped by is_public_ip before this function.
    let compatible=s[..6].iter().all(|n| *n==0);
    let translated=s[..4].iter().all(|n| *n==0) && s[4]==0xffff && s[5]==0;
    if (compatible || translated) && (s[6] != 0 || s[7] != 0) {
        let v4 = std::net::Ipv4Addr::new((s[6] >> 8) as u8, s[6] as u8, (s[7] >> 8) as u8, s[7] as u8);
        return is_public_v4(v4);
    }
    !(ip.is_loopback() || ip.is_unspecified()
        || s[0]==0 // reserved ::/16 forms outside the explicit embedded prefixes
        || (s[0]==0x0064 && s[1]==0xff9b) // unknown translation layouts fail closed
        || (s[0] & 0xfe00) == 0xfc00 // ULA fc00::/7
        || (s[0] & 0xffc0) == 0xfe80 // link-local fe80::/10
        || (s[0] & 0xffc0) == 0xfec0 // DEPRECATED site-local fec0::/10
        || (s[0] & 0xff00) == 0xff00 // multicast ff00::/8
        || (s[0] == 0x2001 && s[1] == 0x0db8) // documentation 2001:db8::/32
        || (s[0] == 0x2001 && s[1] == 0x0002 && s[2] == 0 && s[3] == 0)) // benchmarking 2001:2::/48
}
// std treats IPv4-mapped IPv6 (::ffff:a.b.c.d) as neither loopback nor private — the raw
// v6 checks let ::ffff:127.0.0.1 through. Unwrap it and judge the embedded v4.
fn is_public_ip(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => is_public_v4(v4),
        std::net::IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => is_public_v4(v4),
            None => is_public_v6(v6),
        },
    }
}
fn public_https_host(url: &reqwest::Url) -> bool {
    if url.scheme() != "https" { return false; }
    match url.host_str() {
        None => false,
        Some(h) => {
            // pass #142 (W8-04): the trailing-dot form ("localhost.") used to evade the
            // exact-match suffix checks; normalize before judging.
            let h = h.trim_matches(|c| c == '[' || c == ']').trim_end_matches('.').to_lowercase();
            if h == "localhost" || h.ends_with(".localhost") || h.ends_with(".local") || h.ends_with(".internal") { return false; }
            match h.parse::<std::net::IpAddr>() {
                Ok(ip) => is_public_ip(ip),
                Err(_) => true,
            }
        }
    }
}
// The resolved-IP validation helper every hop shares (pass #142, W8-04): resolve the
// hostname ONCE, refuse if ANY answer is not public, and hand back a client pinned to
// the verified address. Cached per (normalized) host — a cache hit skips the DNS
// round-trip and reuses the client whose address was verified when it was built.
fn dns_slots()->std::sync::Arc<tokio::sync::Semaphore> {
    static SLOTS:OnceLock<std::sync::Arc<tokio::sync::Semaphore>>=OnceLock::new();
    SLOTS.get_or_init(||std::sync::Arc::new(tokio::sync::Semaphore::new(4))).clone()
}
async fn bounded_resolve<F>(deadline:tokio::time::Instant, slots:std::sync::Arc<tokio::sync::Semaphore>, work:F)->Result<Vec<std::net::SocketAddr>,String>
where F:FnOnce()->Result<Vec<std::net::SocketAddr>,String>+Send+'static {
    let permit=tokio::time::timeout_at(deadline,slots.acquire_owned()).await
        .map_err(|_|"DNS_RESOLUTION_TIMEOUT".to_string())?.map_err(|_|"DNS_RESOLVER_CLOSED".to_string())?;
    let task=tauri::async_runtime::spawn_blocking(move || { let _permit=permit; work() });
    tokio::time::timeout_at(deadline,task).await.map_err(|_|"DNS_RESOLUTION_TIMEOUT".to_string())?
        .map_err(|e|format!("DNS_RESOLUTION_FAILED join: {e}"))?
}
async fn pinned_client(url: &reqwest::Url, deadline:tokio::time::Instant) -> Result<reqwest::Client, String> {
    pinned_client_with(url, deadline, asset_clients(), &tokio::time::Instant::now, &|| {}).await
}

async fn pinned_client_with(
    url: &reqwest::Url,
    deadline: tokio::time::Instant,
    clients: &Mutex<HashMap<String, reqwest::Client>>,
    now: &(dyn Fn() -> tokio::time::Instant + Sync),
    before_build: &(dyn Fn() + Sync),
) -> Result<reqwest::Client, String> {
    asset_deadline_live_at(deadline, now())?;
    let raw_host = url.host_str().ok_or("FORBIDDEN")?.to_string();
    let host = raw_host.trim_matches(|c| c == '[' || c == ']').trim_end_matches('.').to_string();
    // pass #154 (own audit): the cache key carries the PORT. Keyed by host alone, a
    // cached client pinned for :443 was handed to an https://host:8443/ image and the
    // request connected to the pinned :443 address — the wrong endpoint, silently.
    let port = url.port_or_known_default().unwrap_or(443);
    let cache_key = format!("{}:{}", host.to_lowercase(), port);
    let cached = {
        let cache = clients.lock().unwrap_or_else(|e| e.into_inner());
        cached_asset_client(&cache, &cache_key, deadline, now())?
    };
    if let Some(c) = cached {
        asset_deadline_live_at(deadline, now())?;
        return Ok(c);
    }
    // pass #96: resolve once, verify every answer, pin. A hostname resolving to ANY
    // non-public address is refused outright (round-robin rebinding included).
    let mut builder = reqwest::Client::builder()
        .http1_only()
        .user_agent(concat!("delcc/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(10))
        // pass #142 (W8-04): NO automatic redirects — asset_fetch's loop validates and
        // drives every hop itself, so the client must never follow one on its own.
        .redirect(reqwest::redirect::Policy::none());
    let host_is_literal = host.parse::<std::net::IpAddr>().is_ok();
    if !host_is_literal {
        let target = format!("{host}:{port}");
        let addrs = bounded_resolve(deadline,dns_slots(),move || {
            use std::net::ToSocketAddrs;
            target.to_socket_addrs().map(|it|it.collect()).map_err(|e|format!("DNS_RESOLUTION_FAILED {e}"))
        }).await?;
        if addrs.is_empty() { return Err("DNS_RESOLUTION_FAILED empty".into()); }
        if let Some(bad) = addrs.iter().find(|a| !is_public_ip(a.ip())) {
            return Err(format!("FORBIDDEN non-public address {bad}"));
        }
        // pass #154 (wave-9 P3 adjudication): pin EVERY validated address, not only the
        // first. Verifying all answers and then using one threw away working addresses
        // and turned a dead first A-record into a fetch failure. All of them are public
        // (the loop above refused otherwise), so pinning the full set keeps the
        // resolve-once-and-verify posture while letting the connector fail over.
        builder = builder.resolve_to_addrs(&host, &addrs);
    }
    asset_deadline_live_at(deadline, now())?;
    before_build();
    let client = builder.build().map_err(|e| format!("client: {e}"))?;
    asset_deadline_live_at(deadline, now())?;
    let mut cache = clients.lock().unwrap_or_else(|e| e.into_inner());
    publish_asset_client(&mut cache, cache_key, client.clone(), deadline, now())?;
    Ok(client)
}
// The hop gate (pass #142, W8-04): resolve a redirect Location against the current URL,
// then apply the SAME string checks as the original — https, public host.
fn redirect_target(current: &reqwest::Url, location: &str) -> Result<reqwest::Url, String> {
    let mut next = current.join(location).map_err(|_| "FORBIDDEN bad redirect location".to_string())?;
    if next.scheme() != "https" { return Err("FORBIDDEN non-https redirect".into()); }
    // pass #163 (wave-12 W12-03): canonicalize the host IN the URL on EVERY hop, exactly
    // as the entry path does (asset_fetch). pinned_client trims the trailing dot for the
    // pin key, but reqwest 0.13.5's override map is keyed by the EXACT request host — a
    // dotted Location host missed the pin and resolved live, re-opening the #142
    // resolve-check/connect gap one hop later.
    let trimmed = next.host_str().map(|h| h.trim_end_matches('.').to_string());
    if let Some(trimmed) = trimmed {
        if next.host_str().map(|h| h != trimmed).unwrap_or(false) {
            let _ = next.set_host(Some(trimmed.as_str()));
        }
    }
    if !public_https_host(&next) { return Err("FORBIDDEN redirect to a non-public host".into()); }
    Ok(next)
}
#[tauri::command]
async fn asset_fetch(url: String) -> Result<String, String> {
    use base64::Engine as _;
    const MAX: usize = 2 * 1024 * 1024;
    const MAX_HOPS: usize = 3;
    let deadline=tokio::time::Instant::now()+std::time::Duration::from_secs(10);
    let mut current: reqwest::Url = url.parse().map_err(|_| "INVALID_ARGUMENT".to_string())?;
    // pass #156 (wave-11 W11-01): canonicalize the host IN the URL. pinned_client
    // trims a trailing dot for validation and for the resolve override's key, but
    // reqwest's override map is keyed by the EXACT request host (0.13.5
    // dns/resolve.rs does a plain get) — a dotted request host missed the pin and
    // resolved live, re-opening the resolve-check/connect gap the #142 gate closed.
    // Normalizing here makes the validation, the cache key, the DNS pin, and the
    // bytes on the wire agree on one host.
    let trimmed = current.host_str().map(|h| h.trim_end_matches('.').to_string());
    if let Some(trimmed) = trimmed {
        if current.host_str().map(|h| h != trimmed).unwrap_or(false) {
            let _ = current.set_host(Some(trimmed.as_str()));
        }
    }
    if !public_https_host(&current) { return Err("FORBIDDEN".to_string()); }
    let mut resp = None;
    for hops in 0..=MAX_HOPS {
        let client = pinned_client(&current,deadline).await?;
        let r = tokio::time::timeout_at(deadline,client.get(current.clone()).header("Accept", "image/*").send()).await
            .map_err(|_|"ASSET_FETCH_TIMEOUT".to_string())?.map_err(|e|format!("send: {e}"))?;
        let status = r.status().as_u16();
        if (300..400).contains(&status) {
            if hops == MAX_HOPS {
                return Err("FORBIDDEN too many redirects".into());
            }
            let loc = r.headers().get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or("FORBIDDEN redirect without a location")?
                .to_string();
            current = redirect_target(&current, &loc)?;
            continue;
        }
        resp = Some(r);
        break;
    }
    let resp = resp.ok_or("FORBIDDEN too many redirects")?;
    let status = resp.status().as_u16();
    if !(200..300).contains(&status) { return Err(format!("API_ERROR {status}")); }
    let ct = resp.headers().get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok()).unwrap_or("").split(';').next().unwrap_or("").trim().to_lowercase();
    if !ct.starts_with("image/") { return Err("UNSUPPORTED".to_string()); }
    // pass #141 (W8-01): streamed + rejected at the cap (read_capped_body) — the old
    // bytes().await fully buffered the response before the size check ran.
    let bytes = tokio::time::timeout_at(deadline,read_capped_body(resp,MAX)).await
        .map_err(|_|"ASSET_FETCH_TIMEOUT".to_string())??;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:{ct};base64,{b64}"))
}

// Rust-side HTTP transport. The WebView fetch stack proved unreliable on this
// box (plain `fetch` to a CORS-open endpoint still died with `Failed to fetch`,
// while curl + python had zero trouble). So: the shell does the talking, the
// page does the rendering. Same trick the official client uses — except ours
// is inspectable right here. Returns {status, body} as JSON text; the frontend
// decides what statuses mean.
// pass #164 (He's queued lane): the submission SSE streams. EventSource cannot carry
// an Authorization header, and api_fetch buffers whole bodies — a stream handed to it
// would never yield — so the shell opens the SSE GET itself on the same judge client,
// parses the frames line-wise, and forwards each complete frame to the webview over a
// Channel. Wire format (live probe 2026-11-12, dev account): `event: ready` +
// `data: {"schema_version":1,...}`, SSE comments (`: heartbeat`) as keepalives. The
// endpoint paths are pinned to exactly the two the public mirror documents; the bearer
// token rides a dedicated parameter, never the generic header map. Idle watchdog: no
// bytes for 90 s drops the connection (the server's own heartbeat is the liveness
// proof), so a silently-dead TCP peer can never hang the transport. Frame bounds: a
// data line is capped at 64 KiB, a frame at 256 KiB — submission payloads are tiny and
// a hostile/server bug must bound the memory, not trust it.
struct NativeStreamOwner { window:String, notify:std::sync::Arc<tokio::sync::Notify> }
fn stream_registry() -> &'static std::sync::Mutex<std::collections::HashMap<u64,NativeStreamOwner>> {
    static REG:std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<u64,NativeStreamOwner>>>=std::sync::OnceLock::new();
    REG.get_or_init(||std::sync::Mutex::new(std::collections::HashMap::new()))
}
fn remove_owned_streams(registry:&mut std::collections::HashMap<u64,NativeStreamOwner>,owner:&str)->Vec<std::sync::Arc<tokio::sync::Notify>> {
    let ids:Vec<_>=registry.iter().filter(|(_,entry)|entry.window==owner).map(|(id,_)|*id).collect();
    ids.into_iter().filter_map(|id|registry.remove(&id).map(|entry|entry.notify)).collect()
}
fn stop_window_streams(owner:&str) {
    let stops=stream_registry().lock().map(|mut r|remove_owned_streams(&mut r,owner)).unwrap_or_default();
    for stop in stops { stop.notify_one(); }
}

fn stream_id_counter() -> &'static std::sync::atomic::AtomicU64 {
    static ID: std::sync::OnceLock<std::sync::atomic::AtomicU64> = std::sync::OnceLock::new();
    ID.get_or_init(|| std::sync::atomic::AtomicU64::new(1))
}

// pass #166 (wave-10 SSE-1/2): the registry is a bounded resource. Each start spawns a
// tokio pump + a TCP connection, so a page looping the command grew tasks/sockets without
// bound (the 90 s watchdog only reaps IDLE streams — a heartbeating server keeps them
// alive). The slot is reserved UNDER the registry lock BEFORE the send, so concurrent
// starts cannot race past the cap; every early return after the reservation releases it.
const MAX_STREAMS: usize = 4;
const MAX_STREAM_PATH_LEN: usize = 256;

// pass #166 (wave-10 SSE-2): the path check, extracted so it is unit-testable. Exactly the
// two documented shapes; the id segment is non-empty all-ASCII-digit, and the whole path
// is length-capped (the token already was, the path was not).
fn is_documented_stream_path(path: &str) -> bool {
    if path.len() > MAX_STREAM_PATH_LEN {
        return false;
    }
    path == "/submissions/stream"
        || (path.starts_with("/participations/")
            && path.ends_with("/submissions/stream")
            // pass #166: prefix and suffix can OVERLAP on a short path
            // ("/participations/submissions/stream"), which would slice backwards.
            && path.len() >= "/participations/".len() + "/submissions/stream".len()
            && {
                let seg = &path["/participations/".len()..path.len() - "/submissions/stream".len()];
                !seg.is_empty() && seg.bytes().all(|b| b.is_ascii_digit())
            })
}

#[tauri::command]
async fn submission_stream_start(
    window: tauri::WebviewWindow,
    path: String,
    token: String,
    on_event: tauri::ipc::Channel<String>,
) -> Result<u64, String> {
    const BASE: &str = "https://oj.tmathcoding.vn/api/v3";
    if !is_documented_stream_path(&path) {
        return Err("stream: path is not a documented submissions stream".into());
    }
    if token.is_empty() || token.len() > 4096 || token.chars().any(|c| c.is_control()) {
        return Err("stream: missing or malformed token".into());
    }
    let id = stream_id_counter().fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    // pass #166 (wave-10 SSE-1): reserve the slot atomically — check-and-insert in ONE
    // lock hold, before any await, so N concurrent starts cannot all pass a stale len().
    let notify = std::sync::Arc::new(tokio::sync::Notify::new());
    {
        let mut reg = stream_registry().lock().map_err(|_| "stream: registry poisoned")?;
        if reg.len() >= MAX_STREAMS {
            return Err("stream: too many concurrent streams".into());
        }
        reg.insert(id,NativeStreamOwner {window:window.label().to_string(),notify:notify.clone()});
    }
    // NQA-1 (the wave-16 adjudication): the slot is reserved BEFORE the request —
    // an unbounded header wait let a held response occupy four slots and exhaust
    // every native stream. The HEADER phase is bounded (30 s); the stream BODY
    // stays unbounded by design (the idle watchdog is the liveness mechanism).
    const HEADERS_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);
    let opening=tokio::time::timeout(
        HEADERS_TIMEOUT,
        http()
            .get(format!("{BASE}{path}"))
            .header("Authorization", format!("Bearer {token}"))
            .header("Accept", "text/event-stream")
            .send(),
    )
;
    let resp = match tokio::select! {
        _=notify.notified()=>{
            let _=stream_registry().lock().map(|mut r|r.remove(&id));
            return Err("stream: owner cancelled while opening".into());
        },
        response=opening=>response,
    } {
        Ok(Ok(r)) => r,
        Ok(Err(e)) => {
            // pass #166: the slot is already reserved — release it or it leaks forever.
            let _ = stream_registry().lock().map(|mut r| r.remove(&id));
            return Err(format!("stream: send: {e}"));
        }
        Err(_) => {
            let _ = stream_registry().lock().map(|mut r| r.remove(&id));
            return Err(format!("stream: response headers timed out ({HEADERS_TIMEOUT:?})"));
        }
    };
    let status = resp.status().as_u16();
    if !(200..300).contains(&status) {
        let _ = on_event.send(serde_json::json!({ "event": "down", "data": format!("HTTP {status}") }).to_string());
        // pass #166: no pump is spawned on this path, so nothing else will remove the slot.
        let _ = stream_registry().lock().map(|mut r| r.remove(&id));
        return Ok(id);
    }
    let pump_id = id;
    tauri::async_runtime::spawn(async move {
        use futures_util::StreamExt;
        let finish = |reg_id: u64| {
            if let Some(n) = stream_registry().lock().ok().and_then(|mut r| r.remove(&reg_id)) {
                n.notify.notify_waiters();
            }
        };
        let mut stream = std::pin::pin!(resp.bytes_stream());
        let mut buf: Vec<u8> = Vec::with_capacity(4096);
        let mut event_name = String::new();
        let mut data = String::new();
        const IDLE: std::time::Duration = std::time::Duration::from_secs(90);
        const LINE_CAP: usize = 64 * 1024;
        const FRAME_CAP: usize = 256 * 1024;
        let mut idle_deadline = tokio::time::Instant::now() + IDLE;
        loop {
            let chunk = tokio::select! {
                _ = notify.notified() => { finish(pump_id); return; }
                _ = tokio::time::sleep_until(idle_deadline) => {
                    let _ = on_event.send(serde_json::json!({ "event": "down", "data": "idle watchdog (no bytes for 90s)" }).to_string());
                    finish(pump_id);
                    return;
                }
                c = stream.next() => match c {
                    Some(Ok(b)) => b,
                    Some(Err(e)) => {
                        let _ = on_event.send(serde_json::json!({ "event": "down", "data": format!("read: {e}") }).to_string());
                        finish(pump_id);
                        return;
                    }
                    None => {
                        let _ = on_event.send(serde_json::json!({ "event": "closed", "data": "stream ended" }).to_string());
                        finish(pump_id);
                        return;
                    }
                },
            };
            idle_deadline = tokio::time::Instant::now() + IDLE;
            for byte in chunk {
                if byte == b'\n' {
                    let mut line = std::mem::take(&mut buf);
                    if line.last() == Some(&b'\r') { line.pop(); }
                    let line_s = String::from_utf8_lossy(&line);
                    if line_s.starts_with(':') {
                        continue; // SSE comment: the server's heartbeat — liveness proof only
                    }
                    if let Some(rest) = line_s.strip_prefix("event:") {
                        event_name = rest.trim().to_string();
                    } else if let Some(rest) = line_s.strip_prefix("data:") {
                        let rest = rest.strip_prefix(' ').unwrap_or(rest);
                        if data.len() + rest.len() > FRAME_CAP || data.lines().count() > 64 {
                            data.clear(); // frame over the bound — refuse the frame, keep the transport
                            event_name.clear();
                            continue;
                        }
                        if !data.is_empty() { data.push('\n'); }
                        data.push_str(rest);
                    }
                    if data.is_empty() && event_name.is_empty() {
                        // blank line with no accumulated frame — dispatch boundary, nothing to send
                    } else if line.is_empty() {
                        let ev = if event_name.is_empty() { "message" } else { event_name.as_str() };
                        // pass #168 (wave-11 N3): a failed send means the webview dropped the
                        // channel (a reload without stop). End the pump with it — this dispatch is
                        // the only send site that LOOPS, so a heartbeating server would otherwise
                        // keep this task + socket alive forever after the page is gone (the idle
                        // watchdog only fires on silence, and heartbeats keep resetting it). The
                        // other four send sites already return immediately, so they need no guard.
                        if on_event.send(serde_json::json!({ "event": ev, "data": data }).to_string()).is_err() {
                            finish(pump_id);
                            return;
                        }
                        data.clear();
                        event_name.clear();
                    }
                    // pass #168 (wave-11 N4): an over-long line is TRUNCATED at LINE_CAP by the
                    // push guard below (bytes past the cap are dropped). The old post-hoc
                    // `line.len() > LINE_CAP { buf.clear() }` could never fire — buf never exceeds
                    // the cap — so it was dead; removed. Safe: the stream is the bell, never data.
                } else if buf.len() < LINE_CAP {
                    buf.push(byte);
                }
            }
        }
    });
    Ok(id)
}

#[tauri::command]
async fn submission_stream_stop(id: u64) -> Result<(), String> {
    if let Some(n) = stream_registry().lock().map_err(|_| "stream: registry poisoned")?.remove(&id) {
        // pass #174 (Sonnet wave-12 L1): notify_waiters() stores NO permit — a stop
        // landing while the pump was inside a chunk-processing iteration (its
        // notified() future not yet created) would be LOST, and the pump would run
        // on forever, uncounted by the MAX_STREAMS cap because the slot was already
        // removed. notify_one() stores a permit, so the NEXT notified() future the
        // pump creates consumes it immediately. The stop can no longer lose the race
        // against the pump's own loop.
        n.notify.notify_one();
    }
    Ok(())
}

fn api_request_url(path:&str)->Result<reqwest::Url,String> {
    const BASE:&str="https://oj.tmathcoding.vn/api/v3";
    let ppath=path.split_once('?').map_or(path,|(p,_)|p);
    if !ppath.starts_with('/') || ppath.contains("..") { return Err("bad path".into()); }
    let url=reqwest::Url::parse(&format!("{BASE}{path}")).map_err(|_|"bad path".to_string())?;
    if url.path()!="/api/v3" && !url.path().starts_with("/api/v3/") { return Err("bad path".into()); }
    Ok(url)
}

#[tauri::command]
async fn api_fetch(
    method: String,
    path: String,
    body: Option<String>,
    headers: HashMap<String, String>,
) -> Result<String, String> {
    let url=api_request_url(&path)?;
    let mut req = http().request(
        method.parse::<reqwest::Method>().map_err(|e| format!("method: {e}"))?, url,
    );
    for (k, v) in &headers {
        req = req.header(k, v);
    }
    // NOTE: do NOT force Content-Type here. The frontend already sends it,
    // and reqwest appends a second copy instead of replacing — the pair of
    // identical `content-type` headers is exactly what the WAF bounced with
    // `Invalid HTTP Header: 'CONTENT-TYPE'` (captured byte-for-byte 2026-10-15).
    if let Some(b) = body {
        req = req.body(b);
    }
    let resp = req.timeout(std::time::Duration::from_secs(30)).send().await.map_err(|e| format!("send: {e}"))?;
    let status = resp.status().as_u16();
    let text = read_capped_text(resp).await?;
    serde_json::to_string(&serde_json::json!({ "status": status, "body": text }))
        .map_err(|e| format!("encode: {e}"))
}

pub const DELCC_LAYOUT: &str = match option_env!("DELCC_LAYOUT") {
    Some(s) => s,
    None => "baseplate",
};

#[tauri::command]
fn get_layout() -> String {
    DELCC_LAYOUT.to_string()
}

// pass #127 (a friend's suggestion via He): F11 toggles the window fullscreen — the
// shell owns the window API, so the webview asks through this command instead of a
// new capability grant. Returns the resulting state for honest logging.
#[tauri::command]
fn toggle_fullscreen(window: tauri::WebviewWindow) -> Result<bool, String> {
    let fs = window.is_fullscreen().map_err(|e| format!("fullscreen: {e}"))?;
    window.set_fullscreen(!fs).map_err(|e| format!("fullscreen: {e}"))?;
    Ok(!fs)
}

// pass #134 (He: the footnote update dot — [Up to date] / [Update available], visible
// even with the tools panel minimized): the ONE honest source for "a newer delcc exists"
// is delcc's own GitHub releases feed (the judge's client-releases feed cannot say it —
// delcc adopts whatever client version that feed demands, by the documented shim, so it
// is always "in sync" with the judge by construction). Posture, disclosed in SECURITY.md:
// a READ-ONLY GET of the repo's latest-release endpoint on api.github.com, no tokens or
// cookies ever attached, 10 s timeout, the same 8 MiB body cap as every other byte path,
// once per boot from the frontend. Comparison: delcc's own CARGO_PKG_VERSION vs the
// release tag (v0.3.36a-alpha → 0,3,36) — numeric triples only; anything unparseable on
// either side is "unknown", and the frontend shows a neutral dot (no evidence, no claim).
// The URL is pinned to exactly one host:path — webview content cannot aim it elsewhere.
#[tauri::command]
async fn update_check() -> Result<String, String> {
    // /releases?per_page=1, NOT /releases/latest: every delcc release ships as a
    // PRERELEASE (the alpha train), and GitHub's latest endpoint excludes prereleases —
    // it 404'd on the live oracle (0.3.37 first boot, element "Update check unavailable").
    // The newest release entry is exactly what "a newer delcc exists" means here.
    const ENDPOINT: &str = "https://api.github.com/repos/afalseskybroken/delcc/releases?per_page=1";
    let current = env!("CARGO_PKG_VERSION").to_string();
    let resp = http().get(ENDPOINT)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .timeout(std::time::Duration::from_secs(10))
        .send().await.map_err(|e| format!("send: {e}"))?;
    let status = resp.status().as_u16();
    if !(200..300).contains(&status) { return Err(format!("API_ERROR {status}")); }
    let body = read_capped_text(resp).await?;
    let list = serde_json::from_str::<serde_json::Value>(&body).map_err(|e| format!("parse: {e}"))?;
    let tag = list.as_array().and_then(|a| a.first())
        .and_then(|r| r.get("tag_name")).and_then(|t| t.as_str()).unwrap_or("").to_string();
    // pass #141 (wave-8 W8-L04): TRI-STATE. An empty/missing/unparseable tag used to
    // encode as update_available:false — indistinguishable from a current install, so a
    // malformed feed read as "Up to date". null = no usable evidence; the frontend maps
    // it to the neutral "unknown" dot (same posture as offline/rate-limited).
    serde_json::to_string(&serde_json::json!({
        "current": current,
        "latest": tag,
        "update_available": update_available_value(&tag, &current),
    }))
    .map_err(|e| format!("encode: {e}"))
}
// The tri-state encoded as JSON: Some(bool) → true/false, None → null.
fn update_available_value(tag: &str, current: &str) -> serde_json::Value {
    match (version_triple(tag), version_triple(current)) {
        (Some(_), Some(_)) => serde_json::Value::Bool(version_gt(tag, current)),
        _ => serde_json::Value::Null,
    }
}

// Numeric-triple comparison for delcc's version spellings: "v0.3.31a-alpha" and
// "0.3.36-alpha" both parse to (0,3,31)/(0,3,36) — leading `v` ignored, each dot component
// takes its numeric prefix, the alpha suffix never compares. Unparseable → None.
fn version_triple(v: &str) -> Option<(u64, u64, u64)> {
    let core = v.trim().strip_prefix('v').unwrap_or(v.trim());
    let mut it = core.split('.');
    let num = |s: Option<&str>| -> Option<u64> {
        let s = s?;
        let digits: String = s.chars().take_while(|c| c.is_ascii_digit()).collect();
        if digits.is_empty() { return None; }
        digits.parse::<u64>().ok()
    };
    let major = num(it.next())?;
    let minor = num(it.next())?;
    let patch = num(it.next())?;
    Some((major, minor, patch))
}
fn version_gt(candidate: &str, current: &str) -> bool {
    match (version_triple(candidate), version_triple(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false, // unknown versions never claim an update exists
    }
}

// pass #136 (wave-5 audit H1, HIGH): the raw-string gate for open_url. The #131b
// handoff claimed the URL "cannot contain a quote itself" — FALSE: a WHATWG parser
// accepts `https://github.com/a" & calc.exe & "b` and keeps `github.com` as the host,
// so the allowlist (which runs on the PARSED copy) passes while the RAW string carries
// the quote into `cmd /C start "" "<url>"` — the quote closes start's argument and the
// rest runs as a command. Server-controlled strings reach this command
// (st.authorization_url on Google sign-in, m.installer_url on the download click), so
// a compromised judge or a TLS-intercepting proxy could drive it. Two layers here:
// (1) this gate — the RAW string must be free of quotes and C0/C1 control characters
// before anything proceeds (belt), and (2) the Windows handoff below calls
// ShellExecuteW DIRECTLY — cmd /C start is gone entirely, so no cmd parser exists to
// reinterpret & | ^ %VAR% even in the worst case (suspenders). Percent-encoding stays
// legal (a plain %XX in a query string is normal); it is inert without cmd.
fn open_url_has_hostile_chars(raw: &str) -> bool {
    raw.bytes().any(|b| b == b'"' || b < 0x20 || b == 0x7f)
}

// System-browser opener for the Google PKCE step. https only; the URL is a single
// argv entry for the OS opener, never passed through a shell.
// pass #78 (Sonnet S6): host allowlist — open_url is the only path from webview
// content to the OS shell, so it opens only hosts delcc has a reason to open: the
// judge, the Google OAuth consent page, the project's GitHub (repo + release
// downloads; the browser follows GitHub's own redirects, not us), and YouTube
// (About-pane video links). Rejections are honest errors the caller can show.
#[tauri::command]
async fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("only https:// urls".into());
    }
    const ALLOWED: &[&str] = &[
        "oj.tmathcoding.vn",                            // the judge itself
        "downloads.tmathcoding.vn",                     // official release feed installer_url (probe 2026-10-27)
        "accounts.google.com",                          // Google OAuth consent (PKCE step)
        "github.com", "objects.githubusercontent.com",  // repo + release downloads
        "www.youtube.com", "www.youtube-nocookie.com", "youtu.be", "m.youtube.com",
    ];
    let parsed = reqwest::Url::parse(&url).map_err(|e| format!("url: {e}"))?;
    let host = parsed.host_str().unwrap_or("");
    if !ALLOWED.contains(&host) {
        return Err(format!("open_url: host '{host}' is not on the allowlist"));
    }
    // pass #136 (wave-5 H1): the gate runs on the RAW string — the parsed copy has
    // already normalized hostile bytes away, which is exactly how the quote survived
    // to the handoff in the first place. Rejected here, before any handoff.
    if open_url_has_hostile_chars(&url) {
        return Err("open_url: the url carries quote or control characters this handoff refuses".into());
    }
    // The handoff receives the PARSED copy (parsed.as_str()) — the canonical form of
    // the same URL the allowlist judged — never the raw string.
    // pass #136: Windows dials ShellExecuteW directly. The #131b `cmd /C start` hop is
    // GONE: with no cmd process there is no command parser to reinterpret & | ^ %VAR%
    // at all, which retires the whole injection class this gate belts against. The
    // canonical default-browser handoff also keeps the #131b property that mattered
    // (explorer.exe treated the argument as a filesystem path and silently opened
    // nothing; ShellExecuteW's "open" verb on an https URL reaches the registered
    // browser, and a return value > 32 proves it dispatched).
    // pass #144 (wave-8 W8-L11): the whole handoff rides spawn_blocking —
    // ShellExecuteW is SYNCHRONOUS, and a sync Tauri command ran it on the main
    // thread, stalling the window for the length of a browser launch.
    #[cfg(target_os = "windows")]
    {
        let canonical = parsed.as_str().to_string();
        tauri::async_runtime::spawn_blocking(move || {
        use windows_sys::Win32::System::Com::CoInitializeEx;
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        // pass #136, the live-smoke finding: ShellExecuteW dispatches URL protocols through
        // the shell's COM objects, and a Tauri command thread has NO COM apartment — the
        // documented prerequisite. Without it the call silently no-ops (the oracle's GitHub
        // button produced nothing while the OS path via PowerShell worked). Initialize here;
        // a thread that already has an apartment answers RPC_E_CHANGED_MODE and is fine as-is.
        let hr = unsafe { CoInitializeEx(std::ptr::null_mut(), 2 /* COINIT_APARTMENTTHREADED */) };
        let verb: Vec<u16> = "open\u{0}".encode_utf16().collect();
        let file: Vec<u16> = canonical.encode_utf16().chain(std::iter::once(0)).collect();
        // SW_SHOWNORMAL = 1 (Win32_UI_WindowsAndMessaging's constant, inlined raw so the
        // shell feature stays the only new one). Success is an HINSTANCE > 32.
        let res = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
        if hr >= 0 {
            // pass #138 (wave-6 fact-check, the auditor was RIGHT): the balance condition
            // was `hr == 0` — S_OK only. CoInitializeEx ALSO returns S_FALSE (1) when the
            // apartment was already initialized, and the COM contract requires EVERY
            // successful init — S_OK and S_FALSE alike — to be balanced by CoUninitialize.
            // The old condition leaked a reference count on every S_FALSE call. SUCCEEDED
            // (hr >= 0) is the documented boundary: S_OK and S_FALSE balance,
            // RPC_E_CHANGED_MODE (a negative failure — the thread already has a different
            // apartment kind) does not. A pool thread runs many commands; each call that
            // took a reference gives it back before returning.
            #[cfg(target_os = "windows")]
            unsafe {
                use windows_sys::Win32::System::Com::CoUninitialize;
                CoUninitialize();
            }
        }
        if (res as isize) <= 32 {
            return Err(format!("open: ShellExecuteW failed ({})", res as isize));
        }
        Ok(())
        })
        .await
        .map_err(|e| format!("join: {e}"))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let canonical = parsed.as_str().to_string();
        tauri::async_runtime::spawn_blocking(move || {
            #[cfg(target_os = "macos")]
            let mut cmd = std::process::Command::new("open");
            #[cfg(all(unix, not(target_os = "macos")))]
            let mut cmd = std::process::Command::new("xdg-open");
            cmd.arg(canonical).spawn().map(|_| ()).map_err(|e| format!("open: {e}"))
        })
        .await
        .map_err(|e| format!("join: {e}"))?
    }
}

// pass #139 (He's wave-6 P3 ruling): the stock window title is delcc's OWN — the #137
// icon revert removed the official mark, and the title now follows it, so a delcc
// window is identifiable as delcc at a glance end to end. The Settings → identity
// override (WINDOW_TITLE_KEY) still wins when set — custom theming keeps the titlebar
// exactly as it had (the #106 feature is untouched).
fn window_title() -> &'static str {
    if DELCC_LAYOUT == "tmath" { "delcc" } else { "delcc \u{2014} custom frontend" }
}

// pass #106 (He): user-customizable window identity — a custom title and/or window icon
// (window + taskbar on Windows) applied live and re-applied on launch from the prefs.
// The .exe file icon is fixed at build time; the Settings copy says so honestly.
// The icon arrives as base64 RGBA the WEBVIEW decoded on a canvas: no image crate, no new
// deps, and any browser-decodable format works. Bounds: title ≤ 120 chars, control chars
// stripped; RGBA exactly w*h*4, ≤ 512×512 (the frontend canvas downscales to ≤ 256).
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdentityIcon {
    width: u32,
    height: u32,
    rgba: String, // base64
}

#[tauri::command]
fn identity_apply(window: tauri::WebviewWindow, title: Option<String>, icon: Option<IdentityIcon>, reset_icon: Option<bool>) -> Result<(), String> {
    if let Some(t) = title {
        let cleaned: String = t.chars().filter(|c| !c.is_control()).take(120).collect();
        let t = if cleaned.trim().is_empty() { window_title().to_string() } else { cleaned };
        window.set_title(&t).map_err(|e| format!("title: {e}"))?;
    }
    if reset_icon.unwrap_or(false) {
        // restore the bundle icon — default_window_icon is the one tauri.conf ships
        use tauri::Manager;
        let img = window.app_handle().default_window_icon().cloned();
        if let Some(img) = img {
            window.set_icon(img).map_err(|e| format!("icon: {e}"))?;
        }
    } else if let Some(ic) = icon {
        if ic.width == 0 || ic.height == 0 || ic.width > 512 || ic.height > 512 {
            return Err("icon: dimensions must be 1..=512 px".into());
        }
        let expected = ic.width as usize * ic.height as usize * 4;
        // pass #154 (own audit): reject an oversized base64 payload BEFORE decoding it.
        // The dimension check alone ran only after the whole string had been allocated
        // and decoded, so the "≤ 512×512" bound did not bound the work.
        let max_encoded = expected.div_ceil(3) * 4 + 4;
        if ic.rgba.len() > max_encoded {
            return Err("icon: base64 payload larger than the declared dimensions".into());
        }
        use base64::Engine;
        let rgba = base64::engine::general_purpose::STANDARD
            .decode(&ic.rgba)
            .map_err(|e| format!("icon: bad base64: {e}"))?;
        if rgba.len() != expected {
            return Err(format!("icon: RGBA payload {} bytes, expected {expected}", rgba.len()));
        }
        let img = tauri::image::Image::new_owned(rgba, ic.width, ic.height);
        window.set_icon(img).map_err(|e| format!("icon: {e}"))?;
    }
    Ok(())
}

fn shutdown_local_jobs(state: Option<&CphState>) -> Result<bool, String> {
    if let Some(state) = state {
        state.cleanup();
    }
    // Cancellation must precede SESSION locking: an active step owns that lock.
    crate::debug::stop_session(None)
}

fn main() {
    // pass #159 (wave-c C1): the restricted-launch multi-call. The CPH capture wraps
    // every untrusted contest-code RUN in this same executable with the magic argv;
    // the launcher branch runs before any app setup, spawns the child under a restricted
    // token (only existing traversal privilege kept, Administrators deny-only,
    // Network deny best-effort, LOW integrity) with the inherited stdio, and exits with the child's code. See
    // src-tauri/src/restrict.rs for the token plumbing and the disclosed residuals.
    //
    // pass #163 (wave-12 W12-10): the whole dispatch is windows-only — `restrict` is
    // `#[cfg(windows)]`, so an ungated call to restricted_child_main broke every
    // non-Windows build. On other platforms the launcher argv never occurs (capture
    // only wraps runs on Windows), so the branch is compiled out entirely.
    #[cfg(windows)]
    {
        let mut argv = std::env::args();
        let invoked = argv.next();
        let magic = argv.next();
        let sep = argv.next();
        if invoked.is_some() && magic.as_deref() == Some("__cph-restricted-child") {
            // the capture sends the magic, the "--" separator, then the child line's
            // pieces (the quoted line arrives as one argument; join restores it)
            if sep.as_deref() != Some("--") {
                eprintln!("delcc: malformed restricted-launch argv");
                std::process::exit(3);
            }
            let rest: Vec<String> = argv.collect();
            let line = rest.join(" ");
            std::process::exit(crate::restrict::restricted_child_main(&line));
        }
    }
    tauri::Builder::default()
        // pass #184 (the wave-15 D6 requirement): the single-instance guard, FIRST
        // in the chain per the plugin contract. The restricted-child argv path above
        // exits before this point, so restricted children never contend for the
        // mutex. The handler focuses the existing window; no second instance ever
        // runs the CPH registry, the debug lanes or the (wire-up-gated) device-key
        // store concurrently.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            use tauri::Manager;
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .on_page_load(|webview,payload| {
            if payload.event()==tauri::webview::PageLoadEvent::Started { stop_window_streams(webview.window().label()); }
        })
        .on_window_event(|window,event| {
            if matches!(event,tauri::WindowEvent::Destroyed) { stop_window_streams(window.label()); }
        })
        .manage(CphState::default())
        .invoke_handler(tauri::generate_handler![api_fetch, site_fetch, asset_fetch, get_layout, toggle_fullscreen, open_url, update_check, fonts_list, cph_detect, cph_set_override, cph_run, cph_compile, cph_stop, debug_start, debug_step, debug_stop, identity_apply, secure_put, secure_get, secure_del, submission_stream_start, submission_stream_stop])
        .setup(move |app| {
            {
                use tauri::Manager;
                // pass #96: point the CPH override registry at the app data dir and load
                // what the user already confirmed in previous sessions — the confirm
                // dialog must only ever fire for a genuinely new/changed override.
                let state: tauri::State<CphState> = app.state();
                if let Ok(dir) = app.path().app_data_dir() {
                    state.set_persist_dir(dir);
                    state.load_persisted_overrides();
                }
                if DELCC_LAYOUT == "tmath" {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.set_title(window_title());
                    }
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building delcc")
        .run(|app, event| {
            // app exit: kill a still-running local job's process tree, drop the cached build dir
            if let tauri::RunEvent::Exit = event {
                use tauri::Manager;
                let state = app.try_state::<CphState>();
                if let Err(error) = shutdown_local_jobs(state.as_deref()) {
                    eprintln!("delcc: debug session shutdown: {error}");
                }
            }
        });
}

#[cfg(test)]
mod asset_tests {
    use super::*;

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
}
