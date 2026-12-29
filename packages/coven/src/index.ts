export { CovenAutomationsClient, createCovenAutomationsClient } from './automations.js';
export type {
  CovenAutomationEvent,
  CovenAutomationEventPage,
  CovenAutomationEventStream,
  CovenAutomationEventsOptions,
  CovenAutomationEventsRequest,
} from './automations-events.js';
export type {
  CovenAutomationCapabilities,
  CovenAutomationCapabilityProfile,
  CovenAutomationVariant,
  CovenAutomationsClientOptions,
  CovenAutomationsTransport,
} from './automations.js';
export type {
  CovenFiniteRegistrationExpectation, CovenFiniteRegistrationHistory, CovenFiniteRegistrationLookupRequest,
} from './automations-finite.js';
export type {
  CovenPsycheCheckExpectation, CovenPsycheCheckHistory, CovenPsycheCheckPin, CovenPsycheCheckRequest,
} from './automations-psyche-check.js';
export type {
  CovenPsycheReportExpectation, CovenPsycheReportHistory, CovenPsycheReportRequest,
} from './automations-psyche-report.js';
export type {
  CovenFiniteRegistrationInspection, CovenFiniteRegistrationInspectionRequest, CovenFiniteRegistrationSelection,
} from './automations-finite-inspection.js';
export type {
  CovenFiniteSubjectObservation, CovenFiniteSubjectRecord, CovenFiniteSubjectRequest, CovenFiniteSubjectSelection,
} from './automations-finite-subject.js';
export type {
  CovenFiniteRegistrationBudget, CovenFiniteRegistrationStatus,
  CovenFiniteRegistrationStatusExpectation, CovenFiniteRegistrationStatusRequest,
} from './automations-finite-status.js';
export { createCovenAutomationsUnixTransport } from './automations-unix.js';
export type { CovenAutomationsUnixTransportOptions } from './automations-unix.js';
export { createCovenAutomationsWindowsTransport } from './automations-windows.js';
export type { CovenAutomationsWindowsTransportOptions } from './automations-windows.js';
export type {
  CovenAutomationReceipt,
  CovenAutomationReceiptDigest,
  CovenAutomationReceiptReadVerification,
  CovenAutomationReceiptResult,
} from './automations-receipts.js';
export { verifyReceipt } from './automations-receipt-verification.js';
export type {
  CovenAutomationReceiptTrustContext,
  CovenAutomationReceiptVerification,
  CovenAutomationReceiptVerificationCheck,
  CovenAutomationReceiptVerificationReason,
} from './automations-receipt-verification.js';
export type {
  CovenAutomationOccurrence,
  CovenAutomationOccurrenceDetail,
  CovenAutomationOccurrenceHistoryOptions,
  CovenAutomationOccurrenceHistoryPage,
  CovenAutomationOccurrenceResult,
  CovenAutomationRunResult,
  CovenAutomationOccurrenceRun,
  CovenAutomationOccurrencesOptions,
  CovenAutomationOccurrencesResult,
  CovenAutomationOccurrenceView,
} from './automations-occurrences.js';
export type { CovenAutomationHistoryCursor } from './automations-history.js';
export type {
  CovenAutomationCommandCommitted,
  CovenAutomationCommandContext,
  CovenAutomationCommandName,
  CovenAutomationDefinitionCommand,
  CovenAutomationDraftInput,
  CovenAutomationRevisionInput,
  CovenAutomationCommandRejected,
  CovenAutomationCommandReplayed,
  CovenAutomationCommandRequest,
  CovenAutomationCommandResult,
  CovenAutomationLifecycleCommand,
  CovenAutomationLifecycleOptions,
  CovenAutomationAttemptRetried,
  CovenAutomationOccurrenceCancelled,
  CovenAutomationRetryTarget,
  CovenAutomationRunControlCommand,
  CovenAutomationRunControlRequest,
  CovenAutomationRunControlResult,
} from './automations-commands.js';
export type {
  CovenAutomationAttempt,
  CovenAutomationRun,
  CovenAutomationRunCancellation,
  CovenAutomationRunHistoryOptions,
  CovenAutomationRunHistoryPage,
  CovenAutomationRunsOptions,
  CovenAutomationRunsResult,
} from './automations-runs.js';
export type {
  CovenAutomationDefinition,
  CovenAutomationDefinitionList,
  CovenAutomationDefinitionReadRequest,
  CovenAutomationHealth,
  CovenAutomationHealthResult,
  CovenAutomationListOptions,
  CovenAutomationRoutine,
} from './automations-definitions.js';
export {
  CovenClient,
  CovenClientError,
  createCovenClient,
  createDiscoveredCovenClient,
  isCovenClientError,
  normalizeCovenError,
} from './client.js';
export type {
  CovenClientOptions,
  CovenDiscoveredClientOptions,
  CovenDiscoveredUnixClientOptions,
  CovenDiscoveredUnixTransportOptions,
  CovenDiscoveredWindowsClientOptions,
  CovenDiscoveredWindowsTransportOptions,
} from './client.js';
export {
  CovenIpcError,
  discoverCovenEndpoint,
  isCovenIpcError,
} from './discovery.js';
export type {
  CovenDiscoveredEndpoint,
  CovenDiscoveryFileIdentity,
  CovenDiscoveryDependencies,
  CovenDiscoverySource,
  CovenEndpointFreshness,
  CovenEndpointOwner,
  CovenExecutableResolver,
  CovenExecFile,
  CovenExecFileError,
  CovenExecFileOptions,
  CovenIpcDiagnostics,
  CovenIpcErrorCode,
  CovenMetadataFileHandle,
  CovenWindowsFileTrustValidator,
  DiscoverCovenEndpointOptions,
} from './discovery.js';
export { COVEN_DAEMON_PROTOCOL } from './schemas.js';
export type { CovenHealth, CovenHealthResponse } from './schemas.js';
export type {
  CovenTransport,
  CovenTransportSecurityProvider,
} from './transport.js';
export {
  CovenDaemonResponseError,
  createCovenUnixTransport,
  isCovenDaemonResponseError,
} from './transport-unix.js';
export type {
  CovenDaemonFailure,
  CovenConnectedSocket,
  CovenHealthTransportLimits,
  CovenSocket,
  CovenSocketConnector,
  CovenUnixFileIdentity,
  CovenUnixPeerIdentity,
  CovenUnixPeerIdentityAdapter,
  CovenUnixTransportDependencies,
  CovenUnixTransportOptions,
  CovenUnixTransportSecurityProvider,
} from './transport-unix.js';
export { createCovenWindowsTransport } from './transport-windows.js';
export type {
  CovenWindowsPipeIdentity,
  CovenWindowsPipeOwnershipAdapter,
  CovenWindowsTransportDependencies,
  CovenWindowsTransportOptions,
  CovenWindowsTransportSecurityProvider,
} from './transport-windows.js';
export {
  COVEN_SESSION_POLICY_CONTRACT,
  COVEN_SESSION_POLICY_PROFILE,
  CovenSessionPolicyClient,
  CovenSessionPolicyError,
  createCovenSessionPolicyClient,
  isCovenSessionPolicyError,
} from './session-policy.js';
export { createCovenSessionPolicyUnixTransport } from './session-policy-unix.js';
export type { CovenSessionPolicyUnixTransportOptions } from './session-policy-unix.js';
export type {
  CovenRestrictedLaunchRequest,
  CovenSessionPolicyClientOptions,
  CovenSessionPolicyDelivery,
  CovenSessionPolicyDiscovery,
  CovenSessionPolicyErrorCode,
  CovenSessionPolicyRefusal,
  CovenSessionPolicyTransport,
  CovenSessionPolicyTransportRequest,
  CovenSessionPolicyTransportResponse,
} from './session-policy.js';

export type { CovenAutomationDefinitionDocument } from './automations-definition-document.js';
export { computeDefinitionDigest, verifyEventIntegrity } from './automations-integrity.js';
export type { CovenAutomationDefinitionDigestResult, CovenAutomationEventIntegrity } from './automations-integrity.js';
export { reduceAutomationEvents } from './automations-event-reducer.js';
export type { CovenAutomationEventReduction, CovenAutomationProjectionJson } from './automations-event-reducer.js';
export {
  CovenMissionContextMismatch,
  CovenMissionError,
  CovenMissionsClient,
  CovenMissionUncertain,
  createCovenMissionsClient,
} from './missions.js';
export type {
  CovenMissionCancelResult,
  CovenMissionCommandOptions,
  CovenMissionsClientOptions,
  CovenMissionSubmitResult,
  CovenMissionWatchOptions,
} from './missions.js';
export type { CovenMissionCommandEnvelope, CovenMissionCommandRequest } from './missions-commands.js';
export type { CovenMissionGetRequest } from './missions-get.js';
export type {
  CovenMissionArtifact,
  CovenMissionAttempt,
  CovenMissionCancellation,
  CovenMissionEnvelopeRef,
  CovenMissionFamiliarRef,
  CovenMissionReason,
  CovenMissionResult,
  CovenMissionState,
  CovenMissionSubmitInput,
  CovenMissionUsage,
  CovenMissionView,
} from './missions-view.js';
