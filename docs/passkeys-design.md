# Windows Hello / TPM-bound key proposal (historical pass #10)

This is an **unimplemented design proposal**, not a description of a shipped
security feature or an implementation specification. The historical pass #10
text described an earlier vault. The January 2, 2027 documentation review
corrects current-source facts and withdraws unsupported protection guarantees.
Current storage boundaries are documented in [SECURITY.md](SECURITY.md).

## Current implementation

In src/lib/vault.ts, a profile lock password is used in two separate
PBKDF2-SHA256 derivations with independent random salts: a verification value
in LockHash and an AES-GCM-256 key that encrypts the saved account password in
EncBlob. **New records use 600,000 iterations.** Existing records retain their
recorded, validated iteration count; bounded older records remain readable.
The earlier 150,000 figure described the old implementation and is not today's
creation policy. The accepted bound is 10,000 through 2,000,000 iterations;
those compatibility limits are not recommendations for new records.

The module's stated scope is casual local exposure. It does not establish
protection against an attacker already executing code in the application or
user session. Passwords and derived keys necessarily become usable during
normal unlock/decryption; the previous claim that application code could leak
only salt/hash/ciphertext was too strong. The profile lock is separate from
the Windows DPAPI credential store described in SECURITY.md.

Losing the lock password can make the saved encrypted password unusable.
Account recovery or logging in again is separate from recovering that blob.
There is no implemented Hello key, TPM sealing operation, Hello opt-in,
capability probe or Hello recovery path in this repository.

## Proposed additional unlock method

A future feature could offer a Windows-native user-verification method for an
additional wrapping key, while preserving a clearly specified recovery path.
This requires a prototype and a reviewed threat model before selecting APIs,
record formats or product promises. A generic user-consent dialog must not be
assumed to bind key use cryptographically, and a TPM provider alone must not
be assumed to enforce a Hello gesture on each operation.

The historical proposal named CNG and WinRT API families as research leads.
Their suitability, key export properties, authorization binding, TPM-backed
availability and failure modes have not been established here. No particular
API constant or command shape in the old draft should be treated as validated
implementation guidance. No Windows dependency is selected by this document.

## Password fallback changes the protection claim

The historical draft proposed keeping the existing password-derived wrapper
alongside a hardware-bound wrapper for the same secret. Under that design,
copying the password wrapper still exposes the existing password-based path.
Adding a hardware-backed path does not remove that path or establish that
copied local storage is useless, that a weak password stops mattering, or
that offline password guessing is eliminated.

A future design must choose and document whether recovery retains that
password-based exposure, requires account reauthentication, or deliberately
loses recoverability after hardware loss. This document does not choose among
those policies. No hardware isolation claim applies to the current product.

## Candidate user experience, subject to design review

- Setup would be explicit opt-in for a supported Windows build and profile.
  Capability would be probed; cancellation or unavailable hardware would be
  visible and would not silently remove an existing lock.
- The lock UI could offer an additional unlock action. Successful verification
  would still need the same current-profile/session ownership checks as the
  password path before credentials become usable.
- Hardware changes, TPM reset, OS reinstall, unavailable verification and
  cancellation need separate recorded outcomes. Falling back to password
  recovery must carry the protection limitation described above.
- Removing an optional unlock method must be explicit and preserve the
  intended remaining recovery method. Cross-platform behavior and migration
  would require their own contract; no Windows-equivalent feature is promised.

## Evidence required before implementation or release

A future scoped proposal should demonstrate the selected API's actual key and
authorization semantics, record versioning and migration, cancellation/session
ownership, corrupt-store behavior, hardware-loss recovery and supported build
configurations. Tests must distinguish mocked UI callbacks from real native
key operations and installed restart. Those results do not exist in this doc.

No Hello code, Tauri commands, Cargo dependencies, UI mockups or platform
support changes are authorized or implemented by this documentation repair.
