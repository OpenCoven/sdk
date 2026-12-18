import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { cleanupOwnedTempRoot, createOwnedTempDirectory } from './owned-temp-directory.mjs';
import {
  createConformanceArtifacts,
  verifyConformanceArtifacts,
} from './create-release-artifacts.mjs';
import {
  assertApiBaseline,
  isJsonOrderEqual,
  readApiBaseline,
  readPackedApiSurfaces,
} from './api-baselines.mjs';
import {
  assertPackedPackagesExcludeSources,
  createPublicPackageOverrides,
  installIsolatedConsumersOfflineAfterWarming,
  packPublicPackages,
  run,
  runPnpm,
  tarballSpecifier,
} from './package-artifacts.mjs';
import {
  PUBLIC_PACKAGES,
  assertApprovedPackageLicense,
} from './repository-metadata.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exampleWorkspaces = [
  'cave-discovery',
  'cave-health',
  'cave-managed-native',
  'coven-health',
  'unified-health',
];
const installedPackageNames = {
  core: 'sdk-core',
  cave: 'cave-client',
  coven: 'coven-client',
  sdk: 'sdk',
};
const rootPackageExports = {
  '.': {
    types: './dist/index.d.ts',
    import: './dist/index.js',
    default: './dist/index.js',
  },
  './package.json': './package.json',
};

function expectedPackageExports(workspaceDirectory) {
  const root = rootPackageExports['.'];
  if (workspaceDirectory === 'core') {
    return {
      '.': root,
      './browser': {
        types: './dist/browser.d.ts',
        import: './dist/browser.js',
        default: './dist/browser.js',
      },
      './package.json': './package.json',
    };
  }
  if (workspaceDirectory === 'cave') {
    return {
      '.': root,
      './managed': {
        types: './dist/managed.d.ts',
        import: './dist/managed.js',
        default: './dist/managed.js',
      },
      './package.json': './package.json',
    };
  }
  return rootPackageExports;
}

function readTarballFile(tarball, path) {
  return execFileSync('tar', ['-xOf', tarball, `package/${path}`], {
    encoding: 'utf8',
  });
}

function assertPackedLicenses(tarballs) {
  for (const { packageName, workspaceDirectory } of PUBLIC_PACKAGES) {
    const manifest = JSON.parse(readTarballFile(tarballs[workspaceDirectory], 'package.json'));
    const selector = readTarballFile(tarballs[workspaceDirectory], 'LICENSE');
    const agpl = readTarballFile(tarballs[workspaceDirectory], 'LICENSE-AGPL');
    const mit = readTarballFile(tarballs[workspaceDirectory], 'LICENSE-MIT');

    assertApprovedPackageLicense(
      manifest.license,
      selector,
      `Packed ${packageName} package`,
    );

    if (
      manifest.name !== packageName ||
      !selector.includes('OpenCoven SDK') ||
      selector.includes('coven-cave') ||
      !agpl.includes('GNU AFFERO GENERAL PUBLIC LICENSE') ||
      !mit.startsWith('MIT License\n')
    ) {
      throw new Error(
        `Packed ${workspaceDirectory} package has inaccurate license metadata or text.`,
      );
    }
  }
}

function assertPackedChangelogs(tarballs) {
  for (const { packageName, workspaceDirectory } of PUBLIC_PACKAGES) {
    const manifest = JSON.parse(readTarballFile(tarballs[workspaceDirectory], 'package.json'));
    const changelog = readTarballFile(tarballs[workspaceDirectory], 'CHANGELOG.md');

    if (!changelog.includes(`## ${manifest.version}`)) {
      throw new Error(
        `Packed ${packageName} package changelog does not contain version ${manifest.version}.`,
      );
    }
  }
}

function expectedPackedDependencies(workspaceDirectory, version) {
  switch (workspaceDirectory) {
    case 'core':
      return {};
    case 'cave':
      return {
        '@hpke/core': '1.9.0',
        '@hpke/dhkem-x25519': '1.8.0',
        '@opencoven/sdk-core': version,
        canonicalize: '5.1.0',
      };
    case 'coven':
      return {
        '@opencoven/sdk-core': version,
      };
    case 'sdk':
      return {
        '@opencoven/cave-client': version,
        '@opencoven/coven-client': version,
        '@opencoven/sdk-core': version,
      };
    default:
      throw new Error(`Unexpected workspace package ${workspaceDirectory}.`);
  }
}

function assertPackedPackageContracts(tarballs) {
  for (const { packageName, workspaceDirectory } of PUBLIC_PACKAGES) {
    const manifest = JSON.parse(readTarballFile(tarballs[workspaceDirectory], 'package.json'));
    const expectedDependencies = expectedPackedDependencies(workspaceDirectory, manifest.version);

    if (
      manifest.main !== './dist/index.js' ||
      manifest.types !== './dist/index.d.ts' ||
      !isJsonOrderEqual(manifest.exports, expectedPackageExports(workspaceDirectory))
    ) {
      throw new Error(
        `Packed ${packageName} package must ship only the reviewed root export map.`,
      );
    }

    if (!isDeepStrictEqual(manifest.dependencies ?? {}, expectedDependencies)) {
      throw new Error(
        `Packed ${packageName} package direct dependencies drifted from the reviewed contract.`,
      );
    }
  }
}

function assertPackedContractFixtures(tarballs) {
  for (const path of [
    'fixtures/contract-fixture.json',
    'fixtures/contract-fixture.sha256',
    'fixtures/contract-fixture.provenance.json',
  ]) {
    const packed = readTarballFile(tarballs.cave, path);
    const source = readFileSync(resolve(root, 'packages/cave', path), 'utf8');
    if (packed !== source) {
      throw new Error(`Packed @opencoven/cave-client ${path} differs from source.`);
    }
  }
}

async function assertPackedApiBaselines(tarballs, artifactRoot) {
  const surfaces = await readPackedApiSurfaces({
    artifactRoot,
    packages: PUBLIC_PACKAGES,
    tarballs,
  });
  for (const { packageName, workspaceDirectory } of PUBLIC_PACKAGES) {
    const surface = surfaces[workspaceDirectory];
    if (surface === undefined) {
      throw new Error(`Packed API surface was missing for ${packageName}.`);
    }
    assertApiBaseline(
      readApiBaseline(root, workspaceDirectory),
      surface,
    );
  }
}

function assertInstalledPackageDirectoryMap() {
  for (const { packageName, workspaceDirectory } of PUBLIC_PACKAGES) {
    if (installedPackageNames[workspaceDirectory] !== packageName.split('/')[1]) {
      throw new Error(`Installed package directory mapping is incomplete for ${packageName}.`);
    }
  }
}

function createToolingDevDependencies(existing = {}) {
  return {
    ...existing,
    '@types/node': '24.13.3',
    typescript: '6.0.3',
  };
}

function rewriteConsumerManifest(manifestPath, tarballs) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const overrides = createPublicPackageOverrides(tarballs);

  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    const section = manifest[field];

    if (!section || typeof section !== 'object') {
      continue;
    }

    for (const packageName of Object.keys(section)) {
      if (packageName in overrides) {
        section[packageName] = overrides[packageName];
      }
    }
  }

  manifest.devDependencies = createToolingDevDependencies(manifest.devDependencies);
  manifest.pnpm = {
    ...(manifest.pnpm ?? {}),
    overrides: {
      ...(manifest.pnpm?.overrides ?? {}),
      ...overrides,
    },
  };

  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function createFixture(fixtureRoot, tarballs) {
  const overrides = createPublicPackageOverrides(tarballs);

  mkdirSync(resolve(fixtureRoot, 'src'), { recursive: true });
  writeFileSync(
    resolve(fixtureRoot, 'package.json'),
    `${JSON.stringify(
      {
        name: 'packed-opencoven-consumer',
        private: true,
        type: 'module',
        dependencies: {
          '@opencoven/sdk-core': tarballSpecifier(tarballs, 'core'),
          '@opencoven/cave-client': tarballSpecifier(tarballs, 'cave'),
          '@opencoven/coven-client': tarballSpecifier(tarballs, 'coven'),
          '@opencoven/sdk': tarballSpecifier(tarballs, 'sdk'),
        },
        pnpm: {
          overrides,
        },
        devDependencies: {
          '@types/node': '24.13.3',
          typescript: '6.0.3',
        },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    resolve(fixtureRoot, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2024',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ['src/**/*.ts'],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    resolve(fixtureRoot, 'src', 'index.ts'),
    `import {
  CaveClient,
  type CaveCanonicalFamiliar,
  type CaveConversation,
  type CaveConversationMessage,
  type CaveProject,
} from '@opencoven/cave-client';
import {
  COVEN_DAEMON_PROTOCOL, CovenClient, createCovenAutomationsWindowsTransport, verifyReceipt,
  computeDefinitionDigest, verifyEventIntegrity, reduceAutomationEvents,
  type CovenAutomationsClient, type CovenAutomationsWindowsTransportOptions,
  type CovenAutomationEvent, type CovenAutomationEventPage, type CovenAutomationEventStream,
  type CovenAutomationEventsOptions, type CovenAutomationEventsRequest,
  type CovenAutomationReceiptTrustContext, type CovenAutomationReceiptVerification,
  type CovenPsycheCheckExpectation, type CovenPsycheCheckHistory, type CovenPsycheCheckPin, type CovenPsycheCheckRequest,
  type CovenPsycheReportExpectation, type CovenPsycheReportHistory, type CovenPsycheReportRequest,
  type CovenFiniteRegistrationExpectation, type CovenFiniteRegistrationHistory,
  type CovenFiniteRegistrationInspection, type CovenFiniteRegistrationInspectionRequest, type CovenFiniteRegistrationSelection,
  type CovenFiniteSubjectObservation, type CovenFiniteSubjectRecord, type CovenFiniteSubjectRequest, type CovenFiniteSubjectSelection,
  type CovenFiniteRegistrationBudget, type CovenFiniteRegistrationStatus, type CovenFiniteRegistrationStatusExpectation,
  type CovenAutomationDefinitionDocument, type CovenAutomationDefinitionDigestResult,
  type CovenAutomationEventIntegrity, type CovenAutomationEventReduction,
} from '@opencoven/coven-client';
import {
  createFileOpenCovenProfileStore,
  createManagedMemorySecretStore,
  createMemoryOpenCovenProfileStore,
  createMemorySecretStore,
  createOpenCovenDiagnosticReport,
  createOpenCovenProfileSecretReference,
  type BoundedPageOptions,
  type FileOpenCovenProfileStoreOptions,
  type OpenCovenDiagnosticReport,
  type OpenCovenProfile,
  type OperationContext,
  type OperationEvent,
} from '@opencoven/sdk-core';
import { createOpenCovenSdk } from '@opencoven/sdk';

const eventCursor: string = 'sequence';
const events: OperationEvent[] = [];
const observer = {
  onEvent(event: OperationEvent) {
    events.push(event);
  },
  onObserverError(error: unknown) {
    throw error;
  },
};
const cave = new CaveClient({
  operation: {
    timeoutMs: 1_000,
    observer,
  },
  transport: {
    health: async (context?: OperationContext) => {
      void context?.signal;
      void context?.deadline;
      return {
        apiVersion: '1.0',
        capabilities: ['health'],
        minimumClientVersion: '0.0.1',
        operations: ['health.read'],
        data: {
          instanceId: 'packed-consumer-cave',
          pairingRequired: true,
          releaseVersion: '0.3.9',
        },
      };
    },
  },
});
const coven = new CovenClient({
  operation: { timeoutMs: 1_000, observer },
  automationsTransport: {
    capabilities: async () => ({
      status: 200, body: new TextEncoder().encode('{"capabilities":[]}'),
    }),
  },
  transport: {
    health: async (context?: OperationContext) => {
      void context?.signal;
      void context?.deadline;
      return {
        ok: true,
        apiVersion: COVEN_DAEMON_PROTOCOL,
        covenVersion: '0.1.0',
        capabilities: {
          sessions: true,
          events: true,
          eventCursor,
          structuredErrors: true,
        },
      };
    },
  },
});
const sdk = createOpenCovenSdk({ cave, coven });
const automations: CovenAutomationsClient = sdk.requireCoven().requireAutomations();
const optionalAutomations: CovenAutomationsClient | undefined = sdk.coven?.automations;
const windowsAutomationsFactory: (
  endpoint: Parameters<typeof createCovenAutomationsWindowsTransport>[0],
  options: CovenAutomationsWindowsTransportOptions,
) => ReturnType<typeof createCovenAutomationsWindowsTransport> = createCovenAutomationsWindowsTransport;
await automations.capabilities();
declare const registration: CovenFiniteRegistrationExpectation;
const history: CovenFiniteRegistrationHistory = await automations.lookupFiniteRegistration(registration);
if (history.status === 'registered') history.at satisfies string;
if (history.status === 'withdrawn') {
  // @ts-expect-error a withdrawal does not report an agreement fingerprint
  history.fingerprint;
}
// @ts-expect-error an operation alone cannot establish the caller's original binding
await automations.lookupFiniteRegistration({ operation: 'partial' });
declare const confirmed: CovenFiniteRegistrationStatusExpectation;
const observed: CovenFiniteRegistrationStatus = await automations.getFiniteRegistrationStatus(confirmed);
const charged: CovenFiniteRegistrationBudget = observed.checks;
// @ts-expect-error historical expectations do not identify all approved registration limits
await automations.getFiniteRegistrationStatus(registration);
// @ts-expect-error a status snapshot never returns the owner's principal
observed.expectedPrincipalId;
const selection: CovenFiniteRegistrationSelection = { automationId: 'check', expectedRevision: 4 };
const inspectionRequest: CovenFiniteRegistrationInspectionRequest = {
  action: 'coven.automations.psyche.finite.inspect.v1', ...selection, agreementRevision: 1,
};
const inspection: CovenFiniteRegistrationInspection = await automations.inspectFiniteRegistration(selection);
inspection.response satisfies 'Observe' | 'Propose' | 'RequestAuthorization';
inspection.checks satisfies CovenFiniteRegistrationBudget;
await automations.inspectFiniteRegistration({ ...selection, agreementRevision: 1 });
// @ts-expect-error a definition revision is required even for a historical agreement
await automations.inspectFiniteRegistration({ automationId: 'check', agreementRevision: 1 });
// @ts-expect-error null does not select the current agreement
await automations.inspectFiniteRegistration({ ...selection, agreementRevision: null });
// @ts-expect-error inspection does not disclose an operation ID
inspection.operation;
declare const draftSubject: CovenFiniteSubjectSelection;
const subjectWire: CovenFiniteSubjectRequest = { action: 'coven.automations.psyche.finite.subject.v1', ...draftSubject };
const unsignedDraft: CovenFiniteSubjectObservation = await automations.observeFiniteSubject(draftSubject);
unsignedDraft.unsigned satisfies true;
const originalDraft: CovenFiniteSubjectRecord = unsignedDraft.observation;
originalDraft.subject.dispatch.audience satisfies 'psyche.automation.v1';
// @ts-expect-error draft observation requires a full registration reference
await automations.observeFiniteSubject({ automationId: 'draft', expectedRevision: 1 });
// @ts-expect-error the original object has no SDK marker
originalDraft.unsigned;
// @ts-expect-error the observation conveys no signed decision
unsignedDraft.ticket;
void subjectWire;
declare const admitted: CovenPsycheCheckExpectation;
const trustedPin: CovenPsycheCheckPin = admitted.pin;
const checkRequest: CovenPsycheCheckRequest = {
  action: 'coven.automations.psyche.lookup.v1', profile: 'coven.psyche.two-lane-digest.v2', adoptionKey: admitted.adoptionKey,
};
const observation: CovenPsycheCheckHistory = await automations.lookupPsycheCheck(admitted);
if (observation.status === 'settled') {
  observation.outcome satisfies 'succeeded' | 'expectation_mismatch';
} else {
  // @ts-expect-error an unresolved admission has no terminal evidence
  observation.receiptId;
}
const { expectedPacketDigest, ...incomplete } = admitted;
// @ts-expect-error the original packet digest is mandatory
await automations.lookupPsycheCheck(incomplete);
void [trustedPin, checkRequest, expectedPacketDigest];
declare const selectedReport: CovenPsycheReportExpectation;
const reportRequest: CovenPsycheReportRequest = {
  action: 'coven.automations.psyche.report.lookup.v1', profile: 'coven.psyche.disposable-report.v1',
  adoptionKey: selectedReport.adoptionKey, expectedFingerprint: selectedReport.expectedFingerprint,
};
const sample: CovenPsycheReportHistory = await automations.lookupPsycheReport(selectedReport);
sample.reportedDependencies satisfies string;
sample.agreementRevision satisfies number;
sample.reportRevision satisfies number;
if (sample.status === 'settled') sample.outcome satisfies 'succeeded' | 'expectation_mismatch';
// @ts-expect-error the original check alone cannot select a finite agreement
await automations.lookupPsycheReport(admitted);
// @ts-expect-error the raw sample stays private
sample.packet;
void reportRequest;
const stream: CovenAutomationEventStream = { kind: 'automation', id: 'morning' };
const query: CovenAutomationEventsOptions = { stream, after: 0 };
const request: CovenAutomationEventsRequest = { action: 'coven.automations.events.subscribe.v1', ...query };
const page: CovenAutomationEventPage = await automations.events(query);
const subscription: AsyncIterableIterator<CovenAutomationEventPage> = automations.subscribe({ stream, checkpoint: page.checkpoint });
for await (const next of subscription) {
  for (const event of next.events) {
    const typedEvent: CovenAutomationEvent = event;
    if (typedEvent.kind === 'run.transitioned') {
      const entity: 'run' = typedEvent.payload.entity;
      void entity;
    }
  }
}
// @ts-expect-error cursors are mutually exclusive
automations.events({ stream, after: 0, checkpoint: 'checkpoint' });
// @ts-expect-error global feed is intentionally unsupported
automations.subscribe({ stream: { kind: 'feed', id: 'all' } });
// @ts-expect-error the producer forbids explicit subscription limits
automations.events({ stream, limit: 100 });
void request;
const expectedReceiptBindings: CovenAutomationReceiptTrustContext = {
  receiptId: 'receipt-daily-notes-0001', automationId: 'daily-notes', automationRevision: 1,
  occurrenceId: 'daily-notes-1756544400000', runId: 'run-daily-notes-0001',
  attemptId: 'att-daily-notes-0001-1', familiarId: 'charm',
};
const localReceiptCheck: CovenAutomationReceiptVerification = verifyReceipt(undefined, expectedReceiptBindings);
const clientReceiptCheck: CovenAutomationReceiptVerification = automations.verifyReceipt(undefined, expectedReceiptBindings);
const localReceiptStatus: 'invalid' | 'unverifiable' = localReceiptCheck.status;
void clientReceiptCheck;
void localReceiptStatus;
declare const completeDefinition: CovenAutomationDefinitionDocument;
const definitionDigest: CovenAutomationDefinitionDigestResult = computeDefinitionDigest(completeDefinition);
const eventIntegrity: CovenAutomationEventIntegrity = verifyEventIntegrity(undefined);
const eventProjection: CovenAutomationEventReduction = reduceAutomationEvents([]);
void definitionDigest;
void eventIntegrity;
void eventProjection;
void optionalAutomations;
void windowsAutomationsFactory;
const store = createMemorySecretStore();
const managedStore = createManagedMemorySecretStore();
const profile: OpenCovenProfile = {
  version: 1,
  name: 'packed-consumer',
  defaultProjectId: 'project-1',
};
const profileStore = createMemoryOpenCovenProfileStore();
const profileFileOptions: FileOpenCovenProfileStoreOptions = {
  path: '/not-called/profiles.json',
};
const diagnostics: OpenCovenDiagnosticReport =
  createOpenCovenDiagnosticReport({
    generatedAt: '2026-08-25T06:50:00.000Z',
    packageVersion: '0.1.0',
    runtime: {
      name: 'node',
      version: 'v24.18.1',
      platform: 'linux',
      architecture: 'x64',
    },
    checks: [{ id: 'cave.discovery', status: 'ok' }],
  });
const controller = new AbortController();
const boundedPageOptions: BoundedPageOptions = { maxPages: 1 };
const caveIterators: [
  AsyncGenerator<CaveCanonicalFamiliar>,
  AsyncGenerator<CaveProject>,
  AsyncGenerator<CaveConversation>,
  AsyncGenerator<CaveConversationMessage>,
] = [
  cave.iterateFamiliars(boundedPageOptions),
  cave.iterateProjects(boundedPageOptions),
  cave.iterateConversations(boundedPageOptions),
  cave.iterateConversationMessages('conversation-1', boundedPageOptions),
];

await store.set('token', 'in-memory');
await managedStore.set('token', 'managed');
await managedStore.clear();
await managedStore.dispose();
await profileStore.set(profile);
await profileStore.get(profile.name);
createOpenCovenProfileSecretReference(profile.name);
void createFileOpenCovenProfileStore;
void profileFileOptions;
void diagnostics;
await cave.health({
  signal: controller.signal,
  timeoutMs: 500,
  observer,
});
await sdk.healthReport({
  signal: controller.signal,
  timeoutMs: 1_000,
  cave: { timeoutMs: 500 },
  coven: { timeoutMs: 500 },
  observer,
});
void events;
void caveIterators;
`,
  );
  writeFileSync(
    resolve(fixtureRoot, 'verify.mjs'),
    `const { strict: assert } = await import('node:assert');
const core = await import('@opencoven/sdk-core');
const { CaveClient } = await import('@opencoven/cave-client');
const { CovenClient, CovenClientError, isCovenClientError, createCovenAutomationsWindowsTransport, verifyReceipt, computeDefinitionDigest, verifyEventIntegrity, reduceAutomationEvents } =
  await import('@opencoven/coven-client');
const { createOpenCovenSdk } = await import('@opencoven/sdk');

assert.equal(typeof createCovenAutomationsWindowsTransport, 'function');
const operationEvents = [];
const contexts = [];
const listAction = 'coven.automations.definition.list.v1';
const lookupAction = 'coven.automations.psyche.finite.lookup.v1';
const subjectAction = 'coven.automations.psyche.finite.subject.v1';
const inspectAction = 'coven.automations.psyche.finite.inspect.v1';
const statusAction = 'coven.automations.psyche.finite.status.v1';
const principal = 'principal:coven-local-owner:' + 'e'.repeat(32);
const operation = '8d37c049-9a3f-4652-9dc4-94eb953b3485';
const ticket = {
  operation, approvalId: 'approval:' + operation, decisionId: 'decision:request:' + operation + ':' + 'b'.repeat(16),
  actionDigest: 'sha256:' + 'a'.repeat(64),
};
const record = { status: 'registered', ticket, at: '2026-12-15T18:30:02.000Z', fingerprint: 'sha256:' + 'f'.repeat(64) };
const snapshot = {
  ...record, automationId: 'check', revision: 1, observedAt: '2026-12-15T18:30:03.000Z', expiresAt: '2026-12-15T18:35:02.000Z',
  checks: { limit: 3, spent: 1, remaining: 2 }, repairs: { limit: 0, spent: 0, remaining: 0 }, checksWithoutSettlement: 1,
};
const selected = { automationId: snapshot.automationId, expectedRevision: 4 };
const { ticket: _ticket, ...observation } = snapshot;
const inspection = {
  ...observation, definitionRevision: 4, acceptedDefinitionRevision: 2, previous: null, startsAt: snapshot.at,
  criteria: 'sha256:' + '1'.repeat(64), scope: 'sha256:' + '2'.repeat(64),
  triggers: 'sha256:' + '3'.repeat(64), checker: 'sha256:' + '4'.repeat(64),
  freshnessSeconds: 600, response: 'RequestAuthorization', status: 'paused',
};
const reportAction = 'coven.automations.psyche.report.lookup.v1';
const checkAction = 'coven.automations.psyche.lookup.v1';
const checkProfile = 'coven.psyche.two-lane-digest.v2';
const { createHash, generateKeyPairSync } = await import('node:crypto');
const unsigned = { executionBinding: {}, invocation: {}, request: {} };
const admission = {
  adoptionKey: 'dispatch:original', expectedAttemptId: 'attempt-1',
  expectedPrincipalId: 'principal:coven-local-owner:' + 'd'.repeat(32),
  expectedAutomationId: 'original', expectedRevision: 1,
  expectedPacketDigest: 'sha256:' + createHash('sha256').update(JSON.stringify(unsigned)).digest('hex'),
  pin: {
    producerInstance: 'original-producer', role: 'dispatch-authority', keyId: 'original-key', proofRef: 'original-proof',
    publicKeyDerHex: generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).toString('hex'),
    validFrom: '2025-01-01T00:00:00.000Z', validUntil: null, revokedAt: null,
  },
};
const draftSubject = { automationId: 'draft', expectedRevision: 2, expectedReference: 'registration:v1:' + '6'.repeat(64) };
let subjectReads = 0;
let reportReads = 0;
let checkReads = 0;
const eventsAction = 'coven.automations.events.subscribe.v1';
const eventStream = { kind: 'automation', id: 'morning' };
const eventPage = {
  stream: eventStream, after: null, nextAfter: null, events: [],
  checkpoint: 'ecp00000000000000000000000000000001', checkpointExpiresAt: '2026-09-21T00:00:00Z',
};
const eventRequests = [];
const automationsClient = new CovenClient({
  transport: { health: () => { throw new Error('Automations must not invoke health'); } },
  operation: {
    timeoutMs: 1_000,
    observer: { onEvent: (event) => operationEvents.push(event), onObserverError: (error) => { throw error; } },
  },
  automationsTransport: {
    capabilities: async (context) => {
      contexts.push(context);
      return { status: 200, body: Buffer.from(JSON.stringify({ capabilities: [{
        id: 'coven.automations', label: 'Automations', adapter: 'coven-daemon', status: 'available',
        policy: 'allow', actions: [listAction, eventsAction, checkAction, reportAction, lookupAction, statusAction, inspectAction, subjectAction], variantNegotiation: {
          version: 1, contractProfile: 'coven.automations.v1', description: 'Negotiation',
          supported: { triggers: [], conditions: [], actions: [], triggerPolicies: [], deliveryPolicies: [], retentionPolicies: [] },
          experimental: [], refused: [], negotiationRules: [],
        },
      }] })) };
    },
    readDefinitions: async (request, context) => {
      contexts.push(context);
      if (request.action === subjectAction) {
        assert.deepEqual(request, { action: subjectAction, ...draftSubject });
        if (++subjectReads === 1) return { status: 403, body: Buffer.from(JSON.stringify({
          action: subjectAction, ok: false, accepted: false, status: 'rejected', reason: 'private',
          error: { code: 'AUTHORITY_REQUIRED', httpStatus: 403, retryable: false, message: 'private' },
        })) };
        return { status: 200, body: Buffer.from(JSON.stringify({
          action: subjectAction, ok: true, accepted: true, status: 'completed', result: inspection,
        })) };
      }
      if (request.action === inspectAction) {
        const choice = request.agreementRevision === undefined ? {} : { agreementRevision: request.agreementRevision };
        assert.deepEqual(request, { action: inspectAction, ...selected, ...choice });
        return { status: 200, body: Buffer.from(JSON.stringify({
          ok: true, accepted: true, action: inspectAction, status: 'completed', result: inspection,
        })) };
      }
      if (request.action === statusAction) {
        assert.deepEqual(request, { action: statusAction, ticket, expectedPrincipalId: principal, expectedFingerprint: record.fingerprint });
        return { status: 200, body: Buffer.from(JSON.stringify({
          ok: true, accepted: true, action: statusAction, status: 'completed', result: snapshot,
        })) };
      }
      if (request.action === lookupAction) {
        assert.deepEqual(request, { action: lookupAction, operation });
        return { status: 200, body: Buffer.from(JSON.stringify({
          ok: true, accepted: true, action: lookupAction, status: 'completed', result: record,
        })) };
      }
      if (request.action === reportAction) {
        assert.deepEqual(request, {
          action: reportAction, profile: 'coven.psyche.disposable-report.v1',
          adoptionKey: admission.adoptionKey, expectedFingerprint: record.fingerprint,
        });
        if (++reportReads === 1) return { status: 404, body: Buffer.from(JSON.stringify({
          action: reportAction, ok: false, accepted: false, status: 'rejected', reason: 'private',
          error: { code: 'NOT_FOUND', httpStatus: 404, retryable: false, message: 'private' },
        })) };
        return { status: 200, body: Buffer.from(JSON.stringify({
          action: reportAction, ok: true, accepted: true, status: 'completed',
          result: { packet: unsigned, receipt: null, reportEvidence: {} },
        })) };
      }
      if (request.action === checkAction) {
        assert.deepEqual(request, { action: checkAction, profile: checkProfile, adoptionKey: admission.adoptionKey });
        if (++checkReads === 1) return { status: 404, body: Buffer.from(JSON.stringify({
          action: checkAction, ok: false, accepted: false, status: 'rejected', reason: 'private',
          error: { code: 'NOT_FOUND', httpStatus: 404, retryable: false, message: 'private' },
        })) };
        return { status: 200, body: Buffer.from(JSON.stringify({
          action: checkAction, ok: true, accepted: true, status: 'completed', result: { packet: unsigned, receipt: null },
        })) };
      }
      if (request.action === eventsAction) {
        eventRequests.push(request);
        return { status: 200, body: Buffer.from(JSON.stringify({
          ok: true, accepted: true, action: eventsAction, status: 'completed', result: eventPage,
        })) };
      }
      assert.deepEqual(request, { action: listAction, includeTombstoned: false });
      return { status: 200, body: Buffer.from(JSON.stringify({
        ok: true, accepted: true, action: listAction, status: 'completed',
        event: { kind: 'automations.changed', action: listAction,
          payload: { routines: [], revisionById: {}, tombstonedAtById: {} } },
      })) };
    },
  },
});
const sdk = createOpenCovenSdk({ coven: automationsClient });
assert.equal(contexts.length, 0);
assert.equal(sdk.coven.automations, sdk.requireCoven().requireAutomations());
const { readFile } = await import('node:fs/promises');
const { createRequire } = await import('node:module');
const { pathToFileURL } = await import('node:url');
const covenManifestUrl = pathToFileURL(createRequire(import.meta.url).resolve('@opencoven/coven-client/package.json'));
const receiptVectors = JSON.parse(await readFile(new URL('./fixtures/automations-receipt-v1/receipt-integrity-validation.vectors.json', covenManifestUrl), 'utf8'));
const receiptBindings = {
  receiptId: 'receipt-daily-notes-0001', automationId: 'daily-notes', automationRevision: 1,
  occurrenceId: 'daily-notes-1756544400000', runId: 'run-daily-notes-0001',
  attemptId: 'att-daily-notes-0001-1', familiarId: 'charm',
};
const receiptCheck = verifyReceipt(receiptVectors.cases[0].receipt, receiptBindings);
assert.equal(receiptCheck.integrity, 'valid');
assert.equal(receiptCheck.status, 'unverifiable');
assert.equal(receiptCheck.receiptAuthentication.status, 'unverified');
assert.equal(receiptCheck.runtimeAuthority.evidence, 'unavailable');
assert.ok(Object.isFrozen(receiptCheck.bindings));
assert.equal(verifyReceipt(receiptVectors.cases[1].receipt, receiptBindings).integrity, 'invalid');
assert.deepEqual(sdk.requireCoven().requireAutomations().verifyReceipt(receiptVectors.cases[0].receipt, receiptBindings), receiptCheck);
assert.equal(contexts.length, 0);
console.log('Packed local receipt verification passed.');
const definitionVectors = JSON.parse(await readFile(new URL('./fixtures/automations-pure-v1/test-vectors.json', covenManifestUrl), 'utf8'));
const definition = definitionVectors.fixtures['definition.golden'];
assert.deepEqual(computeDefinitionDigest(definition), { status: 'computed', digest: definition.integrity });
const reducerVector = JSON.parse(await readFile(new URL('./fixtures/automations-events-v1/event-reducer-determinism.vectors.json', covenManifestUrl), 'utf8')).cases[0];
assert.equal(verifyEventIntegrity(reducerVector.events[0]).integrity, 'unavailable');
const reduction = reduceAutomationEvents(reducerVector.events);
assert.equal(reduction.status, 'projected');
assert.equal(reduction.stateDigest, reducerVector.expectedStateDigest);
assert.equal(reduction.authority, 'unverified');
assert.equal(contexts.length, 0);
console.log('Packed local Automations pure helpers passed.');
const beforeRead = performance.now();
assert.deepEqual(await sdk.requireCoven().requireAutomations().list(),
  { routines: [], revisionById: {}, tombstonedAtById: {} });
assert.equal(contexts[0], contexts[1]);
assert.ok(contexts[0].deadline >= beforeRead + 990);
assert.ok(operationEvents.length > 0);
const automations = sdk.requireCoven().requireAutomations();
assert.deepEqual(await automations.events({ stream: eventStream }), eventPage);
assert.deepEqual(eventRequests, [{ action: eventsAction, stream: eventStream }]);
const subscription = automations.subscribe({ stream: eventStream, checkpoint: eventPage.checkpoint });
assert.equal(eventRequests.length, 1);
assert.deepEqual(await subscription.next(), { done: false, value: eventPage });
assert.deepEqual(await subscription.next(), { done: true, value: undefined });
assert.deepEqual(eventRequests[1], { action: eventsAction, stream: eventStream, checkpoint: eventPage.checkpoint });
const cancelled = automations.subscribe({ stream: eventStream });
await cancelled.return();
assert.deepEqual(await cancelled.next(), { done: true, value: undefined });
const thrown = automations.subscribe({ stream: eventStream });
await assert.rejects(thrown.throw(new Error('stop')), /stop/);
assert.deepEqual(await thrown.next(), { done: true, value: undefined });
assert.equal(eventRequests.length, 2);
assert.deepEqual(await automations.lookupFiniteRegistration({ ticket, fingerprint: record.fingerprint }), {
  operation, historical: true, status: record.status, at: record.at, fingerprint: record.fingerprint,
});
await assert.rejects(automations.lookupFiniteRegistration({ ticket, fingerprint: 'sha256:' + 'e'.repeat(64) }),
  (error) => isCovenClientError(error) && error.code === 'invalid_response');
assert.ok(!JSON.stringify(operationEvents).includes(operation));
console.log('Packed historical finite registration lookup passed.');
const reviewed = {
  ticket, expectedPrincipalId: principal, expectedFingerprint: record.fingerprint, expectedAutomationId: 'check',
  expectedRevision: 1, expectedStartMs: Date.parse(record.at), expectedExpiryMs: Date.parse(snapshot.expiresAt),
  expectedCheckLimit: 3, expectedRepairLimit: 0,
};
const statusRead = await automations.getFiniteRegistrationStatus(reviewed);
assert.deepEqual(statusRead.checks, snapshot.checks);
assert.equal(statusRead.checksWithoutSettlement, 1);
assert.ok(!JSON.stringify(statusRead).includes(ticket.decisionId));
await assert.rejects(automations.getFiniteRegistrationStatus({ ...reviewed, expectedCheckLimit: 4 }),
  (error) => isCovenClientError(error) && error.code === 'invalid_response');
assert.ok(!JSON.stringify(operationEvents).includes(principal));
console.log('Packed finite registration status passed.');
assert.deepEqual(await automations.inspectFiniteRegistration(selected), inspection);
assert.deepEqual(await automations.inspectFiniteRegistration({ ...selected, agreementRevision: 1 }), inspection);
await assert.rejects(automations.inspectFiniteRegistration({ ...selected, agreementRevision: 2 }),
  (error) => isCovenClientError(error) && error.code === 'invalid_response');
assert.ok(!JSON.stringify(operationEvents).includes(inspection.checker));
console.log('Packed finite registration inspection passed.');
for (const code of ['authority_required', 'invalid_response']) {
  await assert.rejects(automations.observeFiniteSubject(draftSubject), (error) => isCovenClientError(error) && error.code === code);
}
assert.equal(subjectReads, 2);
assert.ok(!JSON.stringify(operationEvents).includes(draftSubject.expectedReference));
console.log('Packed finite subject selection and refusal passed.');
await assert.rejects(automations.lookupPsycheCheck(admission),
  (error) => isCovenClientError(error) && error.code === 'not_found');
await assert.rejects(automations.lookupPsycheCheck(admission),
  (error) => isCovenClientError(error) && error.code === 'invalid_response');
assert.equal(checkReads, 2);
for (const field of [admission.adoptionKey, admission.expectedPacketDigest, admission.pin.keyId, admission.expectedPrincipalId]) {
  assert.ok(!JSON.stringify(operationEvents).includes(field));
}
console.log('Packed Psyche check binding and refusal passed.');
const selectedReport = { ...admission, expectedFingerprint: record.fingerprint, expectedAgreementRevision: 1 };
for (const code of ['not_found', 'invalid_response']) {
  await assert.rejects(automations.lookupPsycheReport(selectedReport), (error) => isCovenClientError(error) && error.code === code);
}
assert.equal(reportReads, 2);
assert.ok(!JSON.stringify(operationEvents).includes(record.fingerprint));
console.log('Packed Psyche report binding and refusal passed.');
const unconfigured = new CovenClient({ transport: { health: async () => ({}) } });
assert.equal(unconfigured.automations, undefined);
assert.throws(() => unconfigured.requireAutomations(), (error) =>
  error instanceof CovenClientError && isCovenClientError(error) && error.code === 'not_configured');
console.log('Packed umbrella Automations integration passed.');

for (const coreExport of [
  'createOpenCovenDiagnosticReport',
  'createFileOpenCovenProfileStore',
  'createMemoryOpenCovenProfileStore',
  'createOpenCovenProfileSecretReference',
  'migrateOpenCovenProfileDocument',
  'parseOpenCovenProfile',
]) {
  if (typeof core[coreExport] !== 'function') {
    throw new Error(\`Packed core export \${coreExport} is unavailable.\`);
  }
}

const iteratorClient = new CaveClient({
  transport: {
    health: () => Promise.reject(new Error('Packed iterator transport must remain inert.')),
  },
});
const caveIterators = [
  iteratorClient.iterateFamiliars({ maxPages: 1 }),
  iteratorClient.iterateProjects({ maxPages: 1 }),
  iteratorClient.iterateConversations({ maxPages: 1 }),
  iteratorClient.iterateConversationMessages('conversation-1', { maxPages: 1 }),
];
if (
  caveIterators.some(
    (iterator) =>
      typeof iterator.next !== 'function' ||
      typeof iterator.return !== 'function' ||
      typeof iterator.throw !== 'function',
  )
) {
  throw new Error('Packed Cave iterator methods are unavailable.');
}

const startedAt = Date.now();
let watchdog;
try {
  await Promise.race([
    new CaveClient({
      transport: {
        health: () => new Promise(() => {}),
      },
    }).health({ timeoutMs: 25 }),
    new Promise((_, reject) => {
      watchdog = setTimeout(() => {
        reject(new Error('Packed timeout canary exceeded its watchdog.'));
      }, 1_000);
    }),
  ]);
  throw new Error('Never-settling packed transport unexpectedly resolved.');
} catch (error) {
  if (!error || typeof error !== 'object' || error.normalized?.code !== 'timeout') {
    throw error;
  }
  if (Date.now() - startedAt > 1_000) {
    throw new Error('Packed timeout canary did not reject promptly.');
  }
} finally {
  clearTimeout(watchdog);
}
console.log('Packed timeout canary passed.');

try {
  await import('@opencoven/sdk-core/src/errors.js');
  throw new Error('Deep import unexpectedly succeeded.');
} catch (error) {
  if (error && typeof error === 'object' && error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
    process.exit(0);
  }

  throw error;
}
`,
  );
}

function createManagedBrowserFixture(fixtureRoot, tarballs) {
  const caveTarball = tarballSpecifier(tarballs, 'cave');
  const overrides = createPublicPackageOverrides(tarballs);

  mkdirSync(resolve(fixtureRoot, 'src'), { recursive: true });
  writeFileSync(
    resolve(fixtureRoot, 'package.json'),
    `${JSON.stringify(
      {
        name: 'packed-opencoven-managed-browser-consumer',
        private: true,
        type: 'module',
        dependencies: {
          '@opencoven/cave-client': caveTarball,
        },
        pnpm: {
          overrides,
        },
        devDependencies: {
          esbuild: '0.28.1',
          typescript: '6.0.3',
        },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    resolve(fixtureRoot, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2024',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          types: [],
          noEmit: true,
        },
        include: ['src/**/*.ts'],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    resolve(fixtureRoot, 'src', 'index.ts'),
    `import {
  createManagedCaveClient,
  type CaveManagedCredentialTransport,
} from '@opencoven/cave-client/managed';

const requestId = '018f4f1a-77c2-7a31-8a15-55a25aaba001';
const transport: CaveManagedCredentialTransport = {
  health: async () => ({
    apiVersion: '1.0',
    capabilities: ['health'],
    minimumClientVersion: '0.0.1',
    operations: ['health.read'],
    data: {
      instanceId: 'packed-browser-cave',
      pairingRequired: true,
      releaseVersion: '0.3.9',
    },
  }),
  managedPairingCreate: async () => ({ requestId, expiresAt: 1_755_731_112_617 }),
  managedPairingPoll: async () => ({
    id: requestId,
    status: 'approved',
    expiresAt: 1_755_731_112_617,
  }),
  managedPairingExchange: async () => ({
    credential: {
      id: '018f4f1a-77c2-7a31-8a15-55a25aaba002',
      appName: 'Packed browser',
      installationId: 'packed-browser',
      scopes: ['chat:read'],
      createdAt: 1_755_730_812_617,
      lastUsedAt: null,
      revokedAt: null,
      revocationReason: null,
    },
  }),
  managedCredentialStatus: async () => ({
    status: 'missing',
  }),
  managedForgetCredential: async () => ({ status: 'missing' }),
};

void createManagedCaveClient({ transport });
`,
  );
  writeFileSync(
    resolve(fixtureRoot, 'verify.mjs'),
    `import { inspect } from 'node:util';

const { createManagedCaveClient } = await import('@opencoven/cave-client/managed');
const secret = 'packed-managed-browser-secret-canary';
const requestId = '018f4f1a-77c2-7a31-8a15-55a25aaba001';
const events = [];
let resolveExchange;
let exchangeCalls = 0;
const health = {
  apiVersion: '1.0',
  capabilities: ['health'],
  minimumClientVersion: '0.0.1',
  operations: ['health.read'],
  data: {
    instanceId: 'packed-browser-cave',
    pairingRequired: true,
    releaseVersion: '0.3.9',
  },
};
const credential = {
  id: '018f4f1a-77c2-7a31-8a15-55a25aaba002',
  appName: 'Packed browser',
  installationId: 'packed-browser',
  scopes: ['chat:read'],
  createdAt: 1_755_730_812_617,
  lastUsedAt: null,
  revokedAt: null,
  revocationReason: null,
};
const transport = {
  health: async () => health,
  managedPairingCreate: async () => ({ requestId, expiresAt: 1_755_731_112_617 }),
  managedPairingPoll: async (id) => ({
    id,
    status: 'approved',
    expiresAt: 1_755_731_112_617,
  }),
  managedPairingExchange: async () => {
    exchangeCalls += 1;
    return new Promise((resolve) => {
      resolveExchange = resolve;
    });
  },
  managedCredentialStatus: async () => ({
    status: 'valid',
    access: 'chat:read',
    health,
  }),
  managedForgetCredential: async () => ({ status: 'deleted' }),
  listFamiliars: async () => ({
    apiVersion: '1.0',
    capabilities: [
      'health',
      'pairing',
      'credentials',
      'familiars',
      'projects',
      'conversations',
      'conversation-messages',
      'cursors',
    ],
    minimumClientVersion: '0.0.1',
    operations: [
      'familiars.list',
      'projects.list',
      'conversations.list',
      'conversations.read',
      'messages.list',
    ],
    data: {
      familiars: [{ id: 'cedar', displayName: 'Cedar', role: 'guide' }],
    },
  }),
};
const client = createManagedCaveClient({
  transport,
  operation: {
    observer: {
      onEvent(event) {
        events.push(event);
      },
      onObserverError(error) {
        throw error;
      },
    },
  },
});
const session = await client.createPairing({
  appName: 'Packed browser',
  installationId: 'packed-browser',
  scopes: ['chat:read'],
});
if (JSON.stringify(session).includes(secret)) {
  throw new Error('Managed pairing session exposed the secret canary.');
}
await session.poll();
const controller = new AbortController();
const exchange = session.exchange({ signal: controller.signal }).catch((error) => error);
await new Promise((resolve) => setImmediate(resolve));
controller.abort(new Error(secret));
const aborted = await exchange;
if (!aborted || aborted.normalized?.code !== 'aborted') {
  throw new Error('Managed browser exchange did not preserve abort semantics.');
}
resolveExchange({ credential });
await new Promise((resolve) => setImmediate(resolve));
if (exchangeCalls !== 1) {
  throw new Error('Late managed browser exchange was replayed.');
}
const replay = await session.exchange().catch((error) => error);
if (!replay || replay.normalized?.code !== 'conflict') {
  throw new Error('Managed browser exchange replay was not rejected.');
}
const status = await client.credentialStatus();
const forgot = await client.forgetCredential();
const familiars = await client.listFamiliars();
const malformedClient = createManagedCaveClient({
  transport: {
    ...transport,
    managedPairingCreate: async () => ({
      requestId,
      expiresAt: 1_755_731_112_617,
      bearer: secret,
    }),
  },
});
const malformed = await malformedClient.createPairing({
  appName: 'Packed browser',
  installationId: 'packed-browser-malformed',
  scopes: ['chat:read'],
}).catch((error) => error);
const serialized = JSON.stringify({
  session,
  status,
  forgot,
  familiars,
  malformed,
  events,
  inspect: inspect(malformed),
  message: malformed?.message,
  normalized: malformed?.normalized,
});
if (
  serialized.includes(secret) ||
  malformed?.normalized?.code !== 'invalid_response' ||
  status.status !== 'valid' ||
  forgot !== true ||
  familiars.data[0]?.id !== 'cedar'
) {
  throw new Error('Managed browser packed lifecycle leaked a native secret or failed validation.');
}
console.log('Packed managed browser lifecycle passed.');
`,
  );
  writeFileSync(
    resolve(fixtureRoot, 'bundle.mjs'),
    `import { build } from 'esbuild';

await build({
  bundle: true,
  entryPoints: ['src/index.ts'],
  format: 'esm',
  outfile: 'bundle.mjs',
  platform: 'browser',
});
`,
  );
}

function createPackedExamples({ artifactRoot, exampleRoot, tarballs }) {
  mkdirSync(exampleRoot, { recursive: true });
  writeFileSync(resolve(artifactRoot, 'tsconfig.base.json'), readFileSync(resolve(root, 'tsconfig.base.json')));

  for (const workspaceDirectory of exampleWorkspaces) {
    const sourceDirectory = resolve(root, 'examples', workspaceDirectory);
    const destinationDirectory = resolve(exampleRoot, workspaceDirectory);

    mkdirSync(destinationDirectory, { recursive: true });
    cpSync(resolve(sourceDirectory, 'package.json'), resolve(destinationDirectory, 'package.json'));
    cpSync(resolve(sourceDirectory, 'tsconfig.json'), resolve(destinationDirectory, 'tsconfig.json'));
    cpSync(resolve(sourceDirectory, 'src'), resolve(destinationDirectory, 'src'), {
      recursive: true,
    });
    rewriteConsumerManifest(resolve(destinationDirectory, 'package.json'), tarballs);
  }
}

function assertConsumerDependencyIsolation(consumerRoot) {
  const manifestPath = resolve(consumerRoot, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const declaredDependencies = new Set(
    ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap(
      (field) => Object.keys(manifest[field] ?? {}),
    ),
  );
  const expectations = PUBLIC_PACKAGES.map(({ packageName }) => [
    packageName,
    declaredDependencies.has(packageName),
  ]);

  run(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `const expectations = ${JSON.stringify(expectations)};
for (const [packageName, isDeclared] of expectations) {
  let isResolvable = false;

  try {
    import.meta.resolve(packageName);
    isResolvable = true;
  } catch (error) {
    if (!error || typeof error !== 'object' || error.code !== 'ERR_MODULE_NOT_FOUND') {
      throw error;
    }
  }

  if (isResolvable !== isDeclared) {
    const expectation = isDeclared ? 'resolve' : 'remain unavailable';
    throw new Error(packageName + ' must ' + expectation + ' from ' + process.cwd() + '.');
  }
}
`,
    ],
    consumerRoot,
  );
}

let artifactContext;

try {
  artifactContext = createOwnedTempDirectory({
    prefix: 'opencoven-sdk-verify-package',
  });

  const artifactRoot = artifactContext.rootPath;
  const tarballRoot = resolve(artifactRoot, 'tarballs');
  const fixtureRoot = resolve(artifactRoot, 'packed-consumer');
  const managedBrowserFixtureRoot = resolve(artifactRoot, 'packed-managed-browser-consumer');
  const exampleRoot = resolve(artifactRoot, 'examples');
  mkdirSync(tarballRoot, { recursive: true });

  const tarballs = packPublicPackages({
    root,
    destinationRoot: tarballRoot,
  });
  assertInstalledPackageDirectoryMap();
  assertPackedLicenses(tarballs);
  process.stdout.write('Packed license metadata verified.\n');
  assertPackedChangelogs(tarballs);
  process.stdout.write('Packed changelog metadata verified.\n');
  assertPackedPackageContracts(tarballs);
  process.stdout.write('Packed package manifest contracts verified.\n');
  assertPackedContractFixtures(tarballs);
  process.stdout.write('Packed Cave contract fixtures verified.\n');
  await assertPackedApiBaselines(
    tarballs,
    resolve(artifactRoot, 'api-baseline-runtime'),
  );
  process.stdout.write('Packed API baselines verified.\n');

  const conformanceArtifactRoot = resolve(
    artifactRoot,
    'conformance-artifacts',
  );
  createConformanceArtifacts({
    root,
    outputRoot: conformanceArtifactRoot,
    build: false,
    requireConformanceEvidence: false,
  });
  verifyConformanceArtifacts({
    root,
    artifactRoot: conformanceArtifactRoot,
    requireConformanceEvidence: false,
  });
  process.stdout.write('Conformance artifact manifest verified.\n');

  createFixture(fixtureRoot, tarballs);
  createManagedBrowserFixture(managedBrowserFixtureRoot, tarballs);
  createPackedExamples({
    artifactRoot,
    exampleRoot,
    tarballs,
  });
  const consumerRoots = [
    fixtureRoot,
    managedBrowserFixtureRoot,
    ...exampleWorkspaces.map((workspaceDirectory) =>
      resolve(exampleRoot, workspaceDirectory),
    ),
  ];
  await installIsolatedConsumersOfflineAfterWarming(consumerRoots);
  assertConsumerDependencyIsolation(fixtureRoot);
  runPnpm(['--ignore-workspace', 'exec', 'tsc', '--pretty', 'false'], fixtureRoot);
  assertPackedPackagesExcludeSources(fixtureRoot);
  assertConsumerDependencyIsolation(managedBrowserFixtureRoot);
  runPnpm(
    ['--ignore-workspace', 'exec', 'tsc', '--pretty', 'false'],
    managedBrowserFixtureRoot,
  );
  runPnpm(['--ignore-workspace', 'exec', 'node', 'bundle.mjs'], managedBrowserFixtureRoot);
  run(process.execPath, ['verify.mjs'], managedBrowserFixtureRoot);
  assertPackedPackagesExcludeSources(managedBrowserFixtureRoot);

  for (const workspaceDirectory of exampleWorkspaces) {
    const destinationDirectory = resolve(exampleRoot, workspaceDirectory);
    assertConsumerDependencyIsolation(destinationDirectory);
    runPnpm(['--ignore-workspace', 'run', 'build'], destinationDirectory);
    runPnpm(['--ignore-workspace', 'run', 'start'], destinationDirectory);
    assertPackedPackagesExcludeSources(destinationDirectory);
  }

  run(process.execPath, ['verify.mjs'], fixtureRoot);
  process.stdout.write('Packed package verification passed.\n');
} finally {
  if (artifactContext !== undefined) {
    cleanupOwnedTempRoot(artifactContext);
  }
}
