# Compatibility and deprecation policy

## Supported public surface

The supported SDK surface is the root export of each publishable package:

- `@opencoven/sdk-core`
- `@opencoven/cave-client`
- `@opencoven/coven-client`
- `@opencoven/sdk`

Only each package root and its exported `package.json` subpath are supported.
Source files, build directories, private CLI modules, repository scripts, and
all other package subpaths are implementation details rather than public API.
The supported runtime and maintenance window are defined in
[SUPPORT.md](SUPPORT.md).

## Version compatibility

Before 1.0, OpenCoven follows SemVer precedence while reserving minor releases
for intentional breaking changes. Patch releases must remain compatible with
the current minor release. Consumers should pin an explicit compatible range
and upgrade to the latest supported minor before requesting fixes.

Cave Client v1 compatibility remains producer-declared and additive within the
supported API major version. The SDK rejects malformed required fields,
unsupported protocol majors, and minimum-client requirements newer than the
installed client. Unknown additive fields do not become SDK API unless they are
documented, typed, and added to the reviewed baseline.

The opt-in Coven Automations namespace also exposes bounded `events()` reads
and demand-driven `subscribe()` page iteration for domain streams. This
additive surface requires the producer's exact advertised subscription action;
older daemons fail with `capability_unsupported`. It does not enable background
polling, automatic retries, cursor resets, or global feed consumption. See the
[event contract](packages/coven/README.md#bounded-event-subscriptions) for
checkpoint, cancellation, and response-limit semantics.

Automations `verifyReceipt()` is a local, synchronous integrity and explicit
caller-binding check over the supported public/operational receipt projection
at Coven `aa28d994965a83c0dfba8eaca071e182d605fed1`. It leaves `getReceipt()`
semantics unchanged. Valid local checks return overall `unverifiable`, with
producer authentication and runtime authority evidence unavailable. Optional
digest expectations compare references; they do not verify artifact bytes.
Unknown fields and unsupported variants fail closed. See the
[receipt verification contract](packages/coven/README.md#local-receipt-integrity-and-binding-checks).

The optional Automations `lookupFiniteRegistration()` read requires the exact owner-local advertisement from Coven `802c41946459271cc66cbae5f00c93261e6972e3`. Older producers fail with `capability_unsupported`. Custom transports that switch exhaustively on `CovenAutomationDefinitionReadRequest` must handle the added lookup variant or omit its advertisement. [Historical recovery](packages/coven/README.md#recover-a-finite-registration-decision) preserves uncertainty when the original binding is unavailable.

The separate [registration status read](packages/coven/README.md#inspect-a-confirmed-registration) requires the owner-local `coven.automations.psyche.finite.status.v1` advertisement. With historical lookup support alone, the SDK returns `capability_unsupported` before any status request. Exhaustive custom transports must handle the new `CovenAutomationDefinitionReadRequest` member or omit this advertisement. Existing reads and the canary pin are unchanged.

The optional [agreement inspection read](packages/coven/README.md#recover-an-agreement-after-restart) requires `coven.automations.psyche.finite.inspect.v1` over owner-local IPC. Earlier daemons yield `capability_unsupported` before an inspection request. Exhaustive custom transports must handle the new read variant or omit its advertisement. The existing ticket-based status and historical lookup contracts are unchanged.

The optional [finite subject observation](packages/coven/README.md#observe-a-finite-subject-before-drafting) requires the owner-local `coven.automations.psyche.finite.subject.v1` action. Its unsigned record is private to a trusted author. Custom transports must handle the new read variant or omit the advertisement. The SDK limits the full reply to 16 KiB and accepts the current identity and freshness formats. Unsupported daemons cause no fallback or command.

The optional [Psyche check read](packages/coven/README.md#inspect-an-original-psyche-check) uses the existing `coven.automations.psyche.lookup.v1` action for the two-lane digest v2 profile only. The SDK reports `capability_unsupported` without the exact advertisement. Custom transports switching on `CovenAutomationDefinitionReadRequest` must handle this variant or omit that action. Historical producer verification requires the original packet digest and an independently trusted dispatch pin. Generic `getReceipt()`, `verifyReceipt()` and the released canary pin are unchanged.

The optional [disposable report lookup](packages/coven/README.md#verify-a-disposable-report-sample) requires the exact owner-local `coven.automations.psyche.report.lookup.v1` action. Exhaustive custom transports must handle this read variant or omit its advertisement. The existing two-field `lookupPsycheCheck()` response is unchanged. Unsupported daemons cause no fallback or command.

## Deprecation

An API planned for removal is documented as deprecated, receives a Changeset,
and remains available for at least one subsequent minor release when security
and protocol correctness permit. Removal requires an intentional baseline
change and a migration note. Unsafe behavior may be removed without the normal
window when retaining it would expose credentials, weaken authority validation,
or violate an upstream protocol contract.

## Packed API baselines

The `api-baselines/` directory freezes the packed `dist/index.d.ts`, runtime
export names, and package export map for every publishable package.
`verify:package` builds tarballs, extracts them into an isolated package tree,
loads their runtime exports, and compares all three surfaces to the committed
baseline. Accidental signature, export, or export-map drift fails CI.

After an intentional reviewed API change, regenerate the baselines:

```bash
corepack pnpm@10.34.0 api:baseline:update
git diff -- api-baselines
corepack pnpm@10.34.0 verify:package
```

Baseline changes must accompany the implementation, tests, documentation, and
Changeset that justify the compatibility impact. Never update a baseline only
to silence verification.

Standalone Automations `computeDefinitionDigest()`, `verifyEventIntegrity()`, and
`reduceAutomationEvents()` consume complete caller-supplied objects pinned to
Coven `aa28d994965a83c0dfba8eaca071e182d605fed1`. They provide bounded local digest
consistency and reference projection, with explicit unavailable event integrity
and occurrence continuity. They do not establish producer or runtime authority,
validate scheduler/timezone semantics, or claim full all-stream guarded transition
validation. `get()` remains a legacy routine projection. See the
[local helper contract](packages/coven/README.md#local-definition-digests-and-event-projection)
for bounds and executable-source differences from artifact prose and types.
