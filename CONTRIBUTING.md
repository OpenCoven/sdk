# Contributing

OpenCoven SDK is experimental and keeps its public contracts deliberately
narrow. Prefer focused changes with explicit compatibility and security
behavior.

## Development

Use the pinned Node and pnpm versions:

```bash
corepack pnpm@10.34.0 install --frozen-lockfile
```

Write or update a focused test before changing behavior. Then run the smallest
relevant test command while iterating. Before opening a pull request, run:

```bash
corepack pnpm@10.34.0 verify
git diff --check
```

The verifier covers typechecking, tests, builds, contract and package checks,
release readiness, coverage, property stress tests, and linting.

## Public contracts

- Keep Cave, Coven, core, SDK, and CLI responsibilities separate.
- Preserve import purity: packages must not perform discovery, credential
  lookup, filesystem, network, or daemon I/O at import time.
- Validate untrusted transport responses before exposing them.
- Keep normalized observer and error metadata allowlisted.
- Refresh reviewed contract fixtures with `pnpm sync:contracts` only from the
  authoritative repositories and review the resulting bytes and digests.
- Keep the packed API baselines unchanged unless the public contract change is
  intentional. For an approved change, run
  `corepack pnpm@10.34.0 api:baseline:update`, review the declaration and export
  diff, and include matching tests, docs, and a Changeset.

See [COMPATIBILITY.md](COMPATIBILITY.md) for the supported surface and
deprecation policy.

## Changesets

Add a Changeset for each user-visible package behavior change:

```bash
corepack pnpm@10.34.0 changeset
corepack pnpm@10.34.0 release:status
```

Documentation, tests, and internal maintenance that do not affect a published
package contract generally do not require one. All public packages use fixed
versions; do not alter internal workspace ranges independently.

## Security and privacy

Do not commit credentials, tokens, private keys, private endpoints, or raw
sensitive SDK error causes. Follow [SECURITY.md](SECURITY.md) for vulnerability
reports. Release configuration, publishing workflows, discovery, and local IPC
transport changes require especially careful review.

## Pull requests

Keep each pull request scoped to one coherent change. Explain the observable
behavior, compatibility impact, validation performed, and any release
implications. Do not combine generated output or unrelated cleanup with the
change.

## Verify the packed SDK with Psyche and Compass

From a clean checkout run `corepack pnpm@10.34.0 run conformance:psyche-compass`. Use a native macOS host with Node 24.18.1, npm, the Corepack pnpm shim, Bash, Python 3.10+, Git, tar, OpenSSH, Xcode command-line tools, and rustup with the Psyche-pinned 1.89.0 toolchain. Put the rustup shims on PATH. The runner needs network access for pinned source checkouts, locked dependencies and Playwright 1.64.1 browsers, and local loopback access for the two disposable registries and previews. It builds the native Psyche kit and Cave producer, so allow time and disk space for both builds. Run it separately from other build or verification processes using the same checkout.

The runner first exercises the SDK and Cave revisions accepted in [Compass #36](https://github.com/OpenCoven/coven-compass/issues/36#issuecomment-7283149159), then packs the current SDK and installs its tarballs into a separate consumer. It verifies tarball integrity against the npm install lock and prints SHA-256 package digests. Compass independently compares installed JavaScript with the selected SDK build. Both passes run the packed synthetic fixture (including unsupported version), live single-Project registry, separate live pagination control and loopback browser file-import journey. Receipts include the exact source revisions. The operator-selected capture is historical. Reopening a success after revocation displays the recorded reference and time.

For the experimental Psyche control, the installed consumer uses SDK core’s operation observer and Psyche’s native verifier. The verifier checks the kit, schema, typed decoder and original record bytes. The consumer checks the exact expected digest and verifier disposition and requires the corresponding SDK success or failure event. Controls cover a byte change, incompatible schema version and missing familiar snapshot reference. A pass establishes fixture integrity only. The Project reference from Cave has no binding to this intent, and the supplied snapshot and surface-event IDs remain references. The command exits nonzero on a failed control or prerequisite and removes its temporary builds, captures and stores. [Psyche consumer contract](https://github.com/OpenCoven/psyche/blob/070f8c74357c1d78bfbcc59745034c1b48b028ec/profiles/first-build-profile/CONSUMER.md)

The ordinary full verifier uses the release runtime in `.node-version`. The moving Node 24 lane runs `verify:compat`. Supply a new path through `CONFORMANCE_RECEIPT` or use the receipt path printed on success. Keep the JSON with the revision under review. It records both package sets and install locks, external dependency pins, browser journeys, source revisions, toolchain versions, and the source-built Psyche kit digest. Qualifying a distributed Psyche kit requires its producer artifact ID and independently checked outer and inner digests.

The macOS workflow runs on relevant pull requests, weekly, and on demand. Require a fresh passing receipt to change the integration or promote a supported pilot pair. Check a baseline failure with the corresponding producer owner before attributing it to the candidate. Review changes to the browser lock and external consumer dependency pins alongside the SDK lock. Psyche owns intent verification, Cave owns live access, and Compass owns historical display. A passing observation provides no execution authority or Project-to-intent binding.
