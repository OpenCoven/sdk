# OpenCoven TypeScript SDK

<img src="https://raw.githubusercontent.com/OpenCoven/.github/93d44fab673718401cf8374d1a579813c163db1b/profile/assets/readme-kit/protocol.svg" width="100%" alt="" />

> [!WARNING]
> **Experimental — not ready for public consumption.** This SDK is under active
> development, has not completed its first-release security review, and may
> change without notice. Do not use it for production workloads or with
> production credentials.

This workspace contains four experimental TypeScript SDK release packages and
a private developer CLI workspace for OpenCoven Phase 1b clients, transports,
compatibility contracts, runtime-only Cave discovery and pairing, explicit
Coven daemon health, coordinated health reporting, and shared protocol
infrastructure.

## Release status

This source repository is public, but all workspace packages are explicitly
marked private, are not published, and have standard publishing blocked. The
0.0.1 release inventory contains only `@opencoven/sdk-core`,
`@opencoven/cave-client`, `@opencoven/coven-client`, and `@opencoven/sdk`.
`@opencoven/dev-cli` remains private and is not packed, versioned with, or
published beside that group. Standard publishing also requires
`OPENCOVEN_RELEASE_AUTHORIZATION=publish`; remove or change these gates only as
part of an intentional release process. The 0.0.1 native Chat/real-authority
conformance release matrix is separately frozen to `darwin-arm64`,
`linux-x64`, and `win32-x64`; see [SUPPORT.md](SUPPORT.md) for the distinction
between Node runtime support and this release gate.

The four release manifests and initial changelogs are prepared at **0.0.1**,
with the merged Cave authority contract advertising a `0.0.1` client minimum.
Strict version checks remain unchanged. The source lock now freezes the
replacement private **0.0.1** candidate at
`cd10a3fa1d9900e0dbcb04bbb2477140854fba1d` and its exact tarball bytes. The
#40 re-review blocked the previous candidate `96804bc4` because it predates
High-severity Cave fixes (see
[Second candidate source preparation](RELEASING.md#second-candidate-source-preparation-2026-09-25));
its aggregate and evidence remain historical, as do earlier 0.1.0 artifacts.
This candidate includes the merged Coven Automations APIs and those fixes. Candidate77
records remain historical evidence. This binding selects the merged [Chat #390](https://github.com/OpenCoven/chat/pull/390)
producer `399e1f199417e74db6a1b9096500d0e953fdfa6b`, tree `76adbce55467a6bd276a040284d7004d88e452b8`.
Its reviewed head `b7ceff48066a6649366fc27aa4ca41db064ad5ee` has the same complete tree
and has executable harness authority
`2f72ecedd225759a11889ec4b7dd112b71361d56`, tree `0a2e550bddbeaec405367d1dcb383c38fb10fb51`
([Chat #389](https://github.com/OpenCoven/chat/pull/389), which retries the
Windows run-root rename through a transient access denial), as its sole
parent. Its consumer is still `dabcdd4` from
[Chat #383](https://github.com/OpenCoven/chat/pull/383).
The merge parents are that harness authority and the reviewed head. The validator
checks the merge-to-reviewed-source edge, the source-to-harness edge, and complete
reviewed/delivery tree equality. The intermediate source-authority path is empty
again: this repin landed as a single commit.

This producer retains Chat #311's build-time home isolation, the exact Chat #314
producer-revision resolver, bounded Windows quota diagnostics, and Chat #327's
pinned-main freshness guard, Chat #348's shortened isolated Windows bootstrap
root, and the named report and Coven handshake diagnostics from Chat #361, #363
and #365. It adds Chat #370's two Windows repairs. First, the bootstrap selects
a whole reviewed profile per runner image, because GitHub's gradual rollout of
`20260922.246.2` serves it alongside `20260907.229.1` and the two differ in OS
build, PowerShell and .NET as well as Visual Studio. Second, the Coven
same-user identity scenario accepts exit code 1 from the daemon on Windows only,
after the authenticated stop succeeds: `coven daemon stop` ends the verified
daemon there with `TerminateProcess(handle, 1)`, and requiring 0 had failed that
assertion at its `result` stage on every Windows run. It also adds Chat #374:
a Google Fonts download failure during the frozen Cave build, previously reported
as `compile.module-resolution`, now reports `compile.font-fetch`, and only that
failure retries the Cave build once.
All 25 governed files and ten production
deltas are bound to reviewed Git bytes. Token/profile ownership, native cleanup,
resource limits, and operator isolation remain required. The SDK candidate and
Chat consumer, Cave, and Coven revisions remain frozen.

SDK [#316](https://github.com/OpenCoven/sdk/pull/316) delivered the preceding
Chat #371 binding; that binding is historical and is not the one recorded above.
Its protected runs [36033589858](https://github.com/OpenCoven/chat/actions/runs/36033589858)
and [36038079308](https://github.com/OpenCoven/chat/actions/runs/36038079308) belong
to it, and both completed every platform, validation, attestation and aggregation
job with success. Earlier bindings, SDK #302's Chat #328 binding at
`1c10e63a9ff87934397e8defc2d0b98f3932abe2` among them, are historical.

Protected [run 35566636457](https://github.com/OpenCoven/chat/actions/runs/35566636457)
is historical and belongs to the preceding Chat #328 binding,
not to the binding recorded above. Linux and macOS artifacts independently
passed exact run/job and validator identities, ZIP digests, canonical schema,
privacy/isolation checks, timing, and all 197 ordered assertions each (110 Cave,
46 SDK, 41 Chat). Windows failed at
`phase1.packaging.chat-native-build.build-script` and produced no platform
record. Validation, attestation, and aggregation were skipped. The earlier
[run 35500732205](https://github.com/OpenCoven/chat/actions/runs/35500732205)
failed at the same stage. That stage is now identified: the `aws-lc-sys` build
script, whose deepest relative include exceeded `MAX_PATH` beneath the previous
isolated bootstrap root, which Chat #348 shortens.

Earlier run `35146928092` used Chat #311 / SDK #293 and produced independently
verified Unix records with 197 assertions each. Its Windows checkout-quota
failure is separate from the historical native-build failure and from run
`35138402347`'s operator Cave-home isolation failure.

Historical run `35125287541` failed Windows execution-root cleanup before
isolation validation. Run `35111662551` failed Windows isolation; run
`35100084575` failed Windows secure-store preflight and deletion-purpose cleanup.
Keep these failures distinct. Resolving the Windows evidence-assembly failure
and obtaining a complete authenticated three-platform aggregate remain required.
Chat consumer, candidate, Cave and
Coven identities remain frozen.

Historical protected [run 34977202052](https://github.com/OpenCoven/chat/actions/runs/34977202052)
used Chat producer `047e8ad7f4a2ca5a9009217de3c3f5f32fd98ba6` and SDK #284
validator `e37b195c246d55a5929dc74f7e7d116b1fc6dfd0`. Both validator scopes
were read back at that SDK merge; the frozen workflow and supervisor artifact
were authenticated before environment approval. Linux and macOS passed;
their records independently passed exact identities, canonical schema, private
scans, Cave timing and all 197 ordered assertions each (110 Cave, 46 SDK, 41 Chat).
Windows failed at
`phase1.native-scenarios.native-preflight-installation-secure-store-unavailable`
and produced no record. Validation, attestation and aggregation were skipped.

That historical run exposed the native secure-store category without identifying
the failing installation operation. Chat #297 subsequently landed profile
ownership and cleanup repairs, bounded operation diagnostics, and a restricted
native installation roundtrip. Its ordinary CI passed; SDK #290 landed and both scopes rotated for
run `35111662551`, which failed Windows isolation. Chat #305 adds bounded
diagnostics for that new failure. SDK #38 acceptance remains open.

The following SDK #276 checkpoint is historical.
On 2026-09-15, SDK [#276](https://github.com/OpenCoven/sdk/pull/276)
landed as `6b4e0d04e168c7ccd99df492a0494e223150e2ab` with the verified
Chat #293 binding. Both validator scopes were rotated and read back at that
actual merge. Protected [run 34951851914](https://github.com/OpenCoven/chat/actions/runs/34951851914),
attempt 1, was dispatched with Chat `6fa5dab5` and SDK #276. Its frozen workflow
and supervisor artifact passed independent authentication before environment
approval. Linux and macOS passed independent record identity, Cave timing,
scan, and all 197 ordered assertion checks each. Windows failed at
`phase1.native-scenarios.native-preflight-installation-rpc`, during
`app_installation_id` and before the installation-ID assertion. It published
no record; validation, attestation, and aggregation were skipped. This is
terminal partial evidence, not aggregate acceptance or publication approval.
The RPC's underlying failure remains unclassified; the stage does not prove
a recurrence of the earlier quota-monitor cause.

The prior SDK #275 run `34945048615` is terminal failure: Linux and macOS
records passed independent inspection, while Windows published no record and
failed its bounded checkout directory quota monitor. Downstream attestation
and aggregation were skipped. The [#38 checkpoint](https://github.com/OpenCoven/sdk/issues/38)
tracks subsequent platform records and exact aggregate acceptance.

SDK [#277](https://github.com/OpenCoven/sdk/pull/277) separately delivered
per-client discovery v2 retention, concurrent current-credential preservation,
and snapshots used to pin pairing authority. That development-source change is
not included in frozen candidate `96804bc4` or validated by the SDK #276 run.
SDK #299 and #301 subsequently delivered pairing guard regressions and managed
HPKE iterator continuity; both blockers in #296 are closed. Native adapter
adoption remains separate. Candidate and counterpart authorities stay frozen;
a later candidate needs its own review and evidence.
Complete protected #38 evidence and #40 authorization are still required; see the
[v0.0.1 preparation checklist](RELEASING.md#v001-preparation-decision-2026-09-12)
for the remaining gates and required release sequence.

Bootstrap provenance preparation adds separately signed npm-compatible bundles
without changing the original GitHub build attestation or enabling publication.
The read-only `verify:bootstrap-provenance` command requires actual SHIP evidence;
it neither publishes nor grants the separate manual-bootstrap approval.
Genuine final SDK bundle qualification and registry acceptance remain pending.
See [First-publish bootstrap](RELEASING.md#6-first-publish-bootstrap).

- [Roadmap](docs/ROADMAP.md)
- [0.1 read-only release design](docs/superpowers/specs/2026-08-22-sdk-0.1-read-only-release-design.md)
- [0.1 dependency-ordered delivery program](docs/superpowers/plans/2026-08-22-sdk-0.1-delivery-program.md)
- [GitHub delivery program](https://github.com/OpenCoven/sdk/issues/31)
- [Support policy](SUPPORT.md)
- [Compatibility and deprecation policy](COMPATIBILITY.md)
- [Security policy](SECURITY.md)
- [Release process](RELEASING.md)
- [Contributing](CONTRIBUTING.md)

## Current delivery program

The first public release is intentionally scoped as a secure **read-only**
protocol release. A packed consumer must be able to discover Cave and Coven,
negotiate compatibility, pair through user consent, retain credentials in
native custody, validate live IPC identity, and read canonical state.

SDK [#36](https://github.com/OpenCoven/sdk/issues/36) merged through PR #55 at
`d7f9e69378d6136c2771f60b4c57d7beeaa74f6a`. SDK
[#37](https://github.com/OpenCoven/sdk/issues/37) resolves the next boundary by
deferring the CLI from the 0.1 release group and assigning Phase 1 native trust
adapters to Chat's Tauri layer. Chat
[#27](https://github.com/OpenCoven/chat/issues/27) is closed after landing the
native integration, and
[OpenCoven/chat#30](https://github.com/OpenCoven/chat/pull/30) produced the first packed
real-authority record on `darwin-arm64`. SDK
[#38](https://github.com/OpenCoven/sdk/issues/38) remained open for the required
`linux-x64` and `win32-x64` records on the earlier merged producer path from
[OpenCoven/coven-cave#5044](https://github.com/OpenCoven/coven-cave/pull/5044),
which closed
[OpenCoven/coven-cave#4996](https://github.com/OpenCoven/coven-cave/issues/4996).
The frozen 0.0.1 candidate now has
[authenticated partial Unix records](https://github.com/OpenCoven/sdk/issues/38#issuecomment-5659174495)
from protected run `34796638173`, attempt 1. Windows failed; validation,
attestation, and aggregation were skipped. The earlier Darwin record does
not validate this candidate, and the new Unix records do not establish
complete release acceptance. See the
[dated release-gate checkpoint](RELEASING.md#release-gate-checkpoint-2026-09-14).

Message sending, streaming, attachments, task handoffs, GitHub mutations, and
offline mutation queues are explicitly deferred to separately reviewed
post-release authority milestones. The roadmap and issue program above are the
current plan of record; older Phase 0 plans remain historical evidence rather
than the active release checklist.

| Path | Package | 0.0.1 status | Current purpose |
| --- | --- | --- | --- |
| `packages/core` | `@opencoven/sdk-core` | Release inventory | Transport-neutral errors, compatibility/discovery contracts, operation controls, bounded pagination, allowlisted diagnostics, non-secret profiles, and in-memory secret abstractions |
| `packages/cave` | `@opencoven/cave-client` | Release inventory | Constrained Cave client, runtime discovery/pairing, canonical reads, legacy familiar extensions, and reviewed contract fixtures |
| `packages/coven` | `@opencoven/coven-client` | Release inventory | Constrained Coven discovery/health and separately opt-in session-policy refusal with real Unix IPC and explicit native peer security |
| `packages/sdk` | `@opencoven/sdk` | Release inventory | Optional Cave/Coven coordination without merging source-system identity or errors |
| `packages/cli` | `@opencoven/dev-cli` | Private workspace only | Source-tested `opencoven` command implementation, native keyring integration, and fail-closed native trust injection points |

## Runtime ownership and import purity

The SDK performs no discovery, credential lookup, network, filesystem, or
daemon I/O at import time. Cave pairing/discovery is runtime-only and opt-in;
low-level Cave and Coven models, transports, and normalized errors remain
distinct. Coven discovery and owner-local health transport factories also
perform I/O only when called and require reviewed platform-security providers
where Node cannot prove connected-peer or pipe identity. The coordination
package composes both systems without pretending they share one endpoint,
credential, or failure model.

## Automations v1 artifact canary

The repository can verify an immutable Coven Automations v1 contract bundle
without a sibling Coven checkout or a committed copy of the authority files.
Supply the downloaded archive and all externally recorded identity values:

```bash
corepack pnpm@10.34.0 canary:automations-v1 -- \
  --archive /path/to/coven-automations-v1-contract-<commit>.tar.gz \
  --bundle-sha256 <archive-sha256> \
  --source-commit <40-character-commit> \
  --content-sha256 <contract-content-sha256>
```

The canary verifies gzip and tar structure, an exact supported manifest, every
file size and digest, the content digest, and the expected v1 contract shape.
It accepts the original 17-file layout and the 19-file layout released in Coven
v0.4.4, which adds the conformance-result schema and synthetic vectors. Partial
extensions, unknown files, and inconsistent schema/object/vector references are
rejected. The added result-vector inventory is checked structurally;
`conformanceResultEnvelopeVerification=not-performed` explicitly records that
this canary does not execute result-envelope authentication or release-policy
verification. The CI artifact lock below binds this 19-file layout as released
in Coven v0.4.7.
Before trusting the golden fixtures, it independently recomputes each embedded
`integrity` SHA-256 using the producer's recursive removal of `integrity`
members and canonical key ordering. It requires the golden definition, receipt,
and create-command definition digests, and checks the receipt's definition
digest, automation ID, and revision against the golden definition. Matching
archive/manifest hashes alone do not establish this semantic consistency.
It extracts only into an owned temporary directory, typechecks a consumer
fixture against the bundled declaration, and runs the bundled duplicate,
out-of-order, and reconnect/replay golden vectors through SDK-side reducer
logic.

Integrity checking deliberately accepts only the pinned fixture domain (ASCII
strings and safe integers, plus JSON objects, arrays, booleans, and null).
It is not a general-purpose JCS or public `verifyReceipt` implementation.
`fixtureIntegrity=passed` and `receiptDefinitionBinding=passed` report fixture
consistency only: a receipt with `authentication: "none"` is not authenticated,
and no trust root, principal authorization, runtime evidence, or production
lifecycle certification is inferred. Negative schema cases are not treated as
valid integrity fixtures.

The base-artifact pin names the producer of the released Coven v0.4.10 bundle
(`d6afbffd`), matching the daemon canary release. It includes the lifecycle,
event and import-contract corrections since the historical v0.4.7 pin. See the
[Automations roadmap](docs/ROADMAP.md#coven-automations) for the current
producer status and remaining SDK phases.

The exact-runtime CI job checks out Coven at the locked source commit,
reproduces the deterministic bundle into runner temporary storage, verifies
that its bytes and sidecar manifest match the artifact pins, and runs the full
canary. This remains durable after GitHub Actions artifact retention expires.

While GitHub retains the original workflow artifact, the supplemental live
verifier checks
[`conformance/automations-v1-artifact-lock.json`](conformance/automations-v1-artifact-lock.json)
against GitHub's live repository, producer-workflow, successful run/job, and
artifact metadata. The lock binds Coven artifact `11868030042`, its GitHub
archive digest, the exact source workflow bytes, the contained bundle and
manifest sizes/digests, source commit, content digest, and 19-file count. The
tarball remains an external immutable artifact rather than a committed binary:

```bash
corepack pnpm@10.34.0 verify:automations-v1-evidence
```

## Automations v1 daemon canary

The artifact canary checks the contract a release ships. The daemon canary
checks that the released daemon behaves that way when this SDK's built client
drives it. CI installs `@opencoven/cli` from npm at the version and integrity
locked in
[`conformance/automations-v1-daemon/package-lock.json`](conformance/automations-v1-daemon/package-lock.json),
runs `npm audit signatures` over it, and then runs:

```bash
corepack pnpm@10.34.0 build
corepack pnpm@10.34.0 canary:automations-v1-daemon -- \
  --coven /path/to/node_modules/@opencoven/cli/bin/coven.js \
  --expect-version 0.4.10
```

The canary refuses any binary that does not report the expected version. It
starts `coven daemon serve` in an owned temporary `COVEN_HOME`, with a minimal
environment and no harness, and discovers it the way a consumer would. Then it:

- requires `capabilities()` to advertise every action it sends or reads, plus
  the five run-control commands Coven v0.4.9 implements:
  `occurrence.runNow.v1`, `occurrence.cancel.v1`, `attempt.cancel.v1`,
  `attempt.retry.v1` and `occurrence.recover.v1`;
- creates a draft and requires the daemon's stored `integrity` to equal
  `computeDefinitionDigest()`, then resends it under the same adoption key
  (`replayed`) and with a changed body (`ADOPTION_REPLAY_MISMATCH`);
- revises it, again requiring the stored `integrity` to match, has a stale
  revision refused with `REVISION_CONFLICT` and the current revision, activates
  and pauses it, and reads it back with `get()`;
- stops the daemon with `SIGTERM`, requires it to remove its socket and
  `daemon.json`, starts it again over the same home, and requires the earlier
  activation to come back `replayed` under its adoption key;
- disables the routine, resumes `subscribe()` from a checkpoint taken before the
  restart, and requires exactly the four later lifecycle events followed by the
  final empty page and its checkpoint, then the same tail from a concrete
  `after` cursor;
- requires every lifecycle event to carry its revision's definition
  `integrity`. The created and revised events must carry exactly what create
  and revise returned. The activated, paused and disabled events must carry the
  revised document regenerated at revisions 3–5, as Coven's stored view
  regenerates it. Revisions 2 and 4 share a body, so a digest that ignored the
  revision could not match both;
- requires empty occurrence and run history. The schedule is set twelve hours
  away from the activation, so nothing fires.

It prints one line, for example
`Automations v1 daemon verified: covenVersion=0.4.10 daemonStarts=2 commands=9 … peerIdentity=harness-asserted`.
A failure prints the daemon's own output. On success, failure, `SIGINT`, or
`SIGTERM` (exit 130 or 143), the daemon is stopped and its home removed. Unix
only.

What it does not establish:

- **Peer identity is asserted, not inspected.** Node has no peer-credential API.
  The canary launched the daemon under its own uid in a `0700` home, and checks
  that the home and socket belong to that uid before asserting it. Production
  callers still need a reviewed provider.
- **No run executes.** Runs, receipts, and runtime authority are out of scope.
- **The run-control commands are advertised, not exercised.** This SDK does not
  send them yet: they are [#80](https://github.com/OpenCoven/sdk/issues/80)'s
  Phase 3, which waits for
  [coven#857](https://github.com/OpenCoven/coven/issues/857) and
  [coven#858](https://github.com/OpenCoven/coven/issues/858).
- **`get()` is v0.4.10's legacy routine projection**, not the stored rich
  definition.
- **Coven v0.4.7 published a different digest.** Its lifecycle events,
  occurrences, runs, and receipts carried the digest of that routine projection,
  not the definition's `integrity`. So passing a definition's `integrity` to
  `verifyReceipt()` as the expected `definitionDigest` does not match a v0.4.7
  receipt. Coven v0.4.8 fixed this
  ([coven#1200](https://github.com/OpenCoven/coven/pull/1200)), and the canary
  now fails on the old behavior. Events that v0.4.7 wrote are immutable and keep
  the old digest.

## Choosing a package

| Need | Package |
| --- | --- |
| Shared errors, compatibility/discovery contracts, operation controls, bounded pagination, allowlisted diagnostics, non-secret profiles, or in-memory secrets | `@opencoven/sdk-core` |
| Cave health, runtime pairing/discovery, canonical reads, legacy familiar extensions, or reviewed contract fixtures | `@opencoven/cave-client` |
| Explicit Coven discovery/health or opt-in session-policy refusal and its Unix transport | `@opencoven/coven-client` (direct dependency; supported package-root imports) |
| Optional Cave/Coven coordination | `@opencoven/sdk` |
| Runtime diagnostics, discovery, pairing, credential status, and health commands for repository development only | Private `@opencoven/dev-cli` workspace |

## Private developer CLI contract

`@opencoven/dev-cli` implements these experimental commands in the workspace:

- `opencoven doctor`
- `opencoven discover`
- `opencoven cave pair`
- `opencoven cave status`
- `opencoven cave forget`
- `opencoven coven health`

Every command performs runtime discovery only when invoked, enforces an
explicit reviewed deadline, and keeps human and JSON output secret-free.
`cave pair` uses one absolute budget across create, poll, and exchange.
Production credentials require direct `@napi-rs/keyring` `2.1.0`; the CLI
fails closed with `secure_store_unavailable` and has no file, shell, or
environment fallback. `coven health` requires a real reviewed native
platform-security adapter; the default Node CLI reports
`platform_security_unavailable` rather than fabricating peer ownership proof.
On Windows, the default CLI also fails Cave `discover`, `doctor`, `pair`,
`status`, and `forget` closed with `platform_security_unavailable` until a
reviewed native path ownership/ACL validator is injected through
`CliRuntime.cave.discovery.dependencies.windowsPathTrust`; the CLI never
trusts discovery metadata, file ownership metadata alone, or shell output.
During an active credential commit, `cave status` surfaces a retryable
`credential_update_in_progress`/`disconnected` result instead of clearing the
pending credential.

The CLI is deliberately excluded from 0.1 release artifacts because its
default Windows Cave path validation and Coven peer/pipe validation still need
native adapters. Phase 1 production ownership for those adapters is
OpenCoven Chat's Tauri layer. A future standalone CLI release requires a
separate reviewed native distribution design and packed-binary validation.

## Caller-supplied Cave transports

Low-level clients still accept caller-supplied transports for the exact
operations you need:

```ts
import { CaveClient, isCaveClientError } from '@opencoven/cave-client';

const cave = new CaveClient({
  transport: {
    health: async () => {
      const response = await fetch('https://example.invalid/health');
      return response.json();
    },
  },
});
```

The Cave client does not own the URL, authentication, retry, or fetch policy in
this current surface. Callers may provide cancellation and an optional
SDK-enforced timeout:

```ts
const controller = new AbortController();

await cave.health({
  signal: controller.signal,
  timeoutMs: 5_000,
  observer: {
    onEvent(event) {
      telemetry.record(event);
    },
    onObserverError(error, event) {
      telemetry.recordObserverFailure(error, event);
    },
  },
});
```

There is no default timeout. A configured timeout rejects promptly even when a
transport ignores the supplied signal; only a cooperative transport can stop
its underlying I/O. Transports receive an optional context with the composed
`signal` and absolute monotonic `deadline`.

## Runtime Cave discovery and pairing

`@opencoven/cave-client` also ships an opt-in Client v1 helper that discovers
the local Cave endpoint at runtime, validates the owner-local discovery file,
and persists the exchanged bearer only through an injected `SecretStore`.
Pairing sessions pin to the exact discovered authority record and freshness, so
`poll()`/`exchange()` fail locally before sending the pairing secret if
rediscovery shows a restart, record replacement, or authority mismatch:

```ts
import { createDiscoveredCaveClient } from '@opencoven/cave-client';
import {
  createMemorySecretStore,
  createSecretStoreReference,
} from '@opencoven/sdk-core';

const cave = createDiscoveredCaveClient({
  credentials: {
    store: createMemorySecretStore(),
    reference: createSecretStoreReference('chat.cave'),
  },
});

const session = await cave.createPairing({
  appName: 'OpenCoven Chat',
  installationId: 'chat-install-1',
  scopes: ['chat:read', 'chat:write'],
});

await session.poll();
await session.exchange();
```

The discovered helper performs no import-time I/O. Discovery, pairing, health,
and stored-credential checks happen only when you call those methods.
`session.exchange()` requires an injected credential store; there is no
implicit fallback store. It is also local single-flight: once an exchange
attempt begins, later `poll()`/`exchange()` calls fail locally unless the
attempt failed before any transport send. Pre-send authority mismatches keep
the pairing secret ready and surface retryable `reconcile_required`; once an
exchange request reaches a transport, a later timeout, abort, or discovered
fetch rejection still spends that session locally.
The discovered exchange brackets the single-use request with unauthenticated
health proofs and stores the credential only when the Cave `instanceId`
remains stable. A failed post-exchange proof is terminal for that session and
requires a new pairing.
If a second reader observes a staged credential write mid-commit, authenticated
calls fail locally with retryable `credential_update_in_progress` rather than
deleting the credential that is still being committed.

When you inject `credentials` into `new CaveClient({ transport, credentials })`,
the transport must satisfy `CaveCredentialPersistingTransport` and return the
non-secret `authorityBinding` metadata from `pairingExchange()`. The public
binding carries the Cave instance ID, endpoint URL, an opaque record identity,
device/inode, and freshness, without exposing the canonical discovery-record
path directly. Discovered authenticated calls prove the stored instance ID
through an unauthenticated health request before attaching the bearer.
That separate preflight detects observable restarts but cannot atomically bind
the later HTTP request to the proven process in legacy discovery v1. Final 0.1
security disposition and real-authority/packed-consumer conformance evidence
remain gated on the merged producer path from
[OpenCoven/coven-cave#5044](https://github.com/OpenCoven/coven-cave/pull/5044),
which closed
[OpenCoven/coven-cave#4996](https://github.com/OpenCoven/coven-cave/issues/4996).

## Managed native Cave credentials

Webview hosts can use `createManagedCaveClient()` with a
`CaveManagedNativeTransport` implemented by their native IPC layer. Pairing
secrets and bearers remain behind the native boundary; JavaScript receives only
bounded opaque handles, non-secret authority binding, credential metadata, and
raw non-secret Client v1 envelopes for authoritative SDK parsing. Exchange is
staged and committed only after SDK validation, with exact-handle discard on
validation failure, timeout, abort, or late completion.

The adapter has narrow typed methods for health, pairing, credential state and
forget, familiars, and all five canonical reads. It is not a generic fetch
bridge. Native payloads are rejected if they contain accessors, cycles,
non-JSON values, excessive complexity, or secret- or bearer-bearing fields.
Native bridge rejections are sanitized to a generic availability failure;
structured protocol errors travel through non-2xx raw Client v1 responses.
The packed `cave-managed-native` example verifies pairing, native commit,
credential status, canonical reads, errors, observers, and serialized state
without exposing either secret sentinel.

Tauri-style browser webviews can instead import the browser-safe
`@opencoven/cave-client/managed` subpath. Its
`CaveManagedCredentialTransport` keeps pairing secrets and bearers native while
returning only validated request metadata, pairing status, credential metadata,
and canonical envelopes to the SDK. It also accepts an owner-checked
`CaveManagedDiscoverySource`, so discovery parsing never requires filesystem
access in the webview.

## Cave canonical reads

`CaveClient` ships five one-page methods:

- `listFamiliars()`
- `listProjects()`
- `listConversations()`
- `getConversation()`
- `listConversationMessages()`

It also ships four bounded iterators: `iterateFamiliars()`,
`iterateProjects()`, `iterateConversations()`, and
`iterateConversationMessages()`. There is no detail iterator for
`getConversation()`.

List limits default to exactly `50`, accept only safe integers from `1` through
`100`, and reject invalid values rather than clamping. Cursors are opaque,
strict canonical base64url strings bounded to 512 characters; the SDK validates
their spelling without semantically decoding them. Iterators require either a
positive safe-integer `maxPages` or a caller-owned `AbortSignal`. They are lazy,
request one page at a time, and perform no prefetch, automatic retry, or
implicit whole-corpus walk.

The discovered client uses deterministic `GET` routes:

```text
/api/client/v1/familiars?limit=<limit>[&cursor=<cursor>]
/api/client/v1/projects?limit=<limit>[&cursor=<cursor>]
/api/client/v1/conversations?limit=<limit>[&cursor=<cursor>]
/api/client/v1/conversations/<encodeURIComponent(id)>
/api/client/v1/conversations/<encodeURIComponent(id)>/messages?limit=<limit>[&cursor=<cursor>]
```

Query order is always `limit` then optional `cursor`, and each conversation ID
is encoded as one path segment. Each discovered canonical request first proves
the stored Cave `instanceId` through an unauthenticated health request and then
sends the authenticated request. That is defense in depth, not atomic binding,
for legacy discovery v1. `OpenCoven/coven-cave#4996` closed through
[OpenCoven/coven-cave#5044](https://github.com/OpenCoven/coven-cave/pull/5044);
the remaining gate is real-authority/packed-consumer conformance evidence.

Success and explicit error envelopes require `apiVersion: "1.0"`,
`minimumClientVersion`, `capabilities`, and nonempty `operations`. Explicit Cave
errors remain explicit. Conversation `exitCode` is optional and nullable,
message `parentId` is required and nullable, and consumer-visible count fields
are strict nonnegative safe integers.

`reconcile_required` means the caller must discard derived paging state and
reload canonical state; it is never automatically retried. This is especially
important for message branch drift with
`details.reason: "resume_from_canonical_state"`. The legacy `familiars()`,
`familiarContract()`, and `familiarAnalytics()` methods remain a separate
compatible extension surface.

## Explicit Coven discovery

`@opencoven/coven-client` may discover the owner-local daemon through an
explicit runtime call. Importing the package remains pure. Discovery through a
CLI fallback requires a trusted executable resolver; Unix and Windows health
transports require the platform-appropriate connected-peer or pipe-ownership
provider.

```ts
import {
  createDiscoveredCovenClient,
  type CovenUnixPeerIdentityAdapter,
} from '@opencoven/coven-client';

declare const nativeUnixPeerIdentity: CovenUnixPeerIdentityAdapter;
declare const trustedCovenPath: string;

const coven = await createDiscoveredCovenClient({
  discovery: {
    dependencies: {
      resolveExecutable: () => trustedCovenPath,
    },
  },
  transportSecurity: {
    platform: 'unix',
    peerIdentity: nativeUnixPeerIdentity,
  },
});

await coven.health({ timeoutMs: 5_000 });
```
The package deliberately provides no pathname-only, shell, `lsof`, PowerShell,
private-Node-internals, or permissive trust fallback.
private-Node-internals, or permissive trust fallback.

## Coordinated health

| API | Behavior |
| --- | --- |
| `health()` | Checks configured clients in order and rejects on the first failure |
| `healthReport()` | Starts configured checks concurrently and reports each as `healthy`, `unhealthy`, or `not_configured` |

Top-level SDK timeouts are total budgets across all configured clients.
Per-client timeouts and signals can make one check stricter, but cannot extend
the global deadline. Lifecycle events remain Cave- or Coven-specific and
contain only allowlisted normalized metadata.

Client errors expose stable normalized metadata and retain the original failure
as `cause`:

```ts
try {
  await cave.health();
} catch (error) {
  if (isCaveClientError(error)) {
    console.error(error.normalized.code, error.normalized.requestId);
    console.error(error.cause);
  }
}
```

Do not serialize or log `cause` blindly: it may contain caller or transport
data. Observer events exclude causes, stacks, transport messages, response
payloads, and authority secrets.

## Runtime control errors

| Code | Meaning | Retryable |
| --- | --- | --- |
| `timeout` | The configured operation deadline elapsed | Yes |
| `aborted` | A caller-owned signal cancelled the operation | No |
| `invalid_options` | A timeout or signal option was invalid | No |

Timeouts must be positive safe integers no greater than `2_147_483_647`.
Automatic retries are intentionally not performed.
Retry only transient `timeout`, `not_found`, `connect_failure`,
`service_unavailable`, or `rate_limited` failures after the operator confirms
the local runtime is ready. Version, authority-binding, ownership,
secure-store, and platform-security errors require repair before rerunning.

## Production checklist

- Do not adopt these unpublished experimental packages in production yet.
- Configure an explicit timeout for every remote or IPC operation.
- Define which application component owns each cancellation signal.
- Implement both observer callbacks and route observer failures to a safe sink.
- Supply application-managed persistent credential storage; SDK memory stores
  are non-persistent.
- Supply reviewed native IPC identity providers where required.
- Treat error causes as sensitive and log only normalized or event metadata.
- Complete the dependency-ordered 0.1 program, real-authority conformance,
  security disposition, and release validation before production adoption.

Reviewed Cave and Coven fixture bytes are committed under their client
packages and verified locally. The Cave fixture provenance manifest pins
`OpenCoven/coven-cave` commit
`e806655a7100e9d589662a6f3817c3fd8cde48ad`, producer paths, and SHA-256.
Refresh fixture bytes with
`pnpm sync:contracts -- --cave-root <path> --coven-root <path>` before running
the offline contract verifier. Explicitly prove a checkout is at the pinned
producer commit and byte-identical with
`pnpm verify:cave-authority -- --cave-root <path>`. No authority source tree is
imported at runtime, and packed-package verification compares all three
vendored Cave contract artifacts byte for byte. Packed tests also install the
generated tarballs and verify canonical-read methods, iterators, and types
through package-root imports without source-checkout or deep-import fallback.

## Validation

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
node scripts/verify-contracts.mjs
node scripts/verify-package.mjs
pnpm verify:development-release-configuration
pnpm test:coverage
pnpm test:stress
pnpm lint
```

`corepack pnpm@10.34.0 verify` runs that canonical sequence after installation.
The remote evidence gate is separate and scopes the GitHub token to its single
command:

```bash
GH_TOKEN=... OPENCOVEN_GH_PATH="$(command -v gh)" \
  corepack pnpm@10.34.0 verify:release
```

`pack-public-packages.mjs` is the reusable tarball producer for cross-repository
consumers such as the Chat packed-package canary. It prints JSON containing a
process-created temporary `artifactRoot` plus the packed tarball paths for
callers that intentionally retain those artifacts.

Runnable deterministic examples are documented in
[`examples/README.md`](examples/README.md).

## Merged branch cleanup

GitHub automatically deletes future merged PR branches in this repository. For
existing branches or attached local worktrees, run the guarded cleanup from a
different clean checkout:

```bash
pnpm cleanup:merged -- --branch <branch> --pr <number> --dry-run
pnpm cleanup:merged -- --branch <branch> --pr <number> --delete-remote
```

The command verifies the exact merged PR and recorded head commit, confirms its
merge commit is on the remote base branch, refuses dirty or locked worktrees and
changed remote branches, and then removes only the named worktree and branch.
This supports squash merges even when the base advanced before merge. Local and
remote ref deletion use expected commit IDs to reject concurrent changes.
Remote deletion is opt-in.

## Local security checks

Install the repository hooks once per checkout:

```bash
pre-commit install
```

The hook scans staged changes for likely credentials and private keys. To scan
the current branch's full Git history before sharing or publishing work, install
Gitleaks and run:

```bash
gitleaks git .
```

## License

OpenCoven SDK is dual-licensed under AGPL-3.0-only OR MIT. See
[`LICENSE`](LICENSE).
