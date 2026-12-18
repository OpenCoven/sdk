import { CovenClientError, normalizeCovenError } from './client-errors.js';
import { parsePolicyJson } from './policy-json.js';
import { integer, object } from './automations-read-validation.js';
import {
  AUTOMATION_EVENTS_MAX_BYTES, decodeEvents, eventsRequestBytes, type CovenAutomationEventPage, type CovenAutomationEventsRequest,
} from './automations-events.js';
import { decodeReceiptRead, receiptId, type CovenAutomationReceiptResult } from './automations-receipts.js';
import { AUTOMATION_HISTORY_MAX_BYTES, historyCursor } from './automations-history.js';
import {
  RUN_HISTORY_CURSOR_MAX_LENGTH, runHistoryPayload, runsPayload,
  type CovenAutomationRunHistoryPage, type CovenAutomationRunsResult,
} from './automations-runs.js';
import {
  occurrenceHistoryPayload, occurrencePayload, occurrencesPayload,
  occurrenceView, runPayload,
  type CovenAutomationOccurrenceHistoryPage, type CovenAutomationOccurrenceResult, type CovenAutomationOccurrencesResult, type CovenAutomationOccurrenceView,
  type CovenAutomationRunResult,
} from './automations-occurrences.js';
import {
  FINITE_LOOKUP, FINITE_LOOKUP_MAX_BYTES, finiteHistory, finiteOperation,
  type CovenFiniteRegistrationExpectation, type CovenFiniteRegistrationHistory, type CovenFiniteRegistrationLookupRequest,
} from './automations-finite.js';
import {
  CHECK_LOOKUP, CHECK_MAX_BYTES, checkHistory, checkKey,
  type CovenPsycheCheckExpectation, type CovenPsycheCheckHistory, type CovenPsycheCheckRequest,
} from './automations-psyche-check.js';
import { CHECK_PROFILE, pinDigest } from './automations-psyche-outcome.js';
import {
  REPORT_LOOKUP, REPORT_PROFILE, reportHistory, type CovenPsycheReportExpectation,
  type CovenPsycheReportHistory, type CovenPsycheReportRequest,
} from './automations-psyche-report.js';
import {
  FINITE_STATUS, finiteStatus, statusRequest, type CovenFiniteRegistrationStatus,
  type CovenFiniteRegistrationStatusExpectation, type CovenFiniteRegistrationStatusRequest,
} from './automations-finite-status.js';
import {
  FINITE_INSPECT, finiteInspection, inspectionRequest, type CovenFiniteRegistrationInspection,
  type CovenFiniteRegistrationInspectionRequest,
} from './automations-finite-inspection.js';
import {
  FINITE_SUBJECT, finiteSubject, subjectRequest, type CovenFiniteSubjectObservation, type CovenFiniteSubjectRequest,
} from './automations-finite-subject.js';
import { missionGetBytes, type CovenMissionGetRequest } from './missions-get.js';

/** Executable compatibility shape, not the normative rich AutomationDefinition. */
export interface CovenAutomationRoutine {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly status: 'ACTIVE' | 'PAUSED' | 'DISABLED';
  readonly rrule: string;
  readonly timezone: string;
  readonly misfire: 'latest';
  readonly overlap: 'forbid';
  readonly timeoutMinutes: number;
  readonly runtime: string;
  readonly prompt: string;
  readonly familiarId?: string;
  readonly cwd?: string;
  readonly outputTarget?: string;
  readonly model?: string;
  readonly tags?: readonly string[];
  readonly retry?: {
    readonly maxAttempts: number;
    readonly backoffPolicy: 'none' | 'fixed' | 'exponential';
    readonly backoffSeconds?: number;
    readonly retryableClasses?: readonly ('transient_dispatch' | 'lease_expired' | 'runtime_unavailable')[];
  };
}

export interface CovenAutomationDefinitionList {
  readonly routines: readonly CovenAutomationRoutine[];
  readonly revisionById: Readonly<Record<string, number>>;
  readonly tombstonedAtById: Readonly<Record<string, string>>;
}

export type CovenAutomationDefinition =
  | { readonly routine: null }
  | {
    readonly routine: CovenAutomationRoutine;
    readonly revision: number;
    readonly tombstonedAt: string | null;
  };

export interface CovenAutomationListOptions {
  readonly includeTombstoned?: boolean;
}

export interface CovenAutomationHealth {
  readonly automationId: string;
  readonly nextDueAt: string | null;
  readonly lastPlannedAt: string | null;
  readonly lastStartedAt: string | null;
  readonly lastSuccessAt: string | null;
  readonly consecutiveFailures: number;
  readonly leaseOwner: string | null;
  readonly leaseExpiresAt: string | null;
  readonly staleReason: string | null;
  readonly currentAttempt: number | null;
  readonly maxAttempts: number;
  readonly retryNotBefore: string | null;
  readonly consecutiveExhaustions: number;
  readonly quarantinedAt: string | null;
  readonly quarantineFailureClass: string | null;
  readonly quarantineReason: string | null;
}

export interface CovenAutomationHealthResult {
  readonly health: CovenAutomationHealth;
}

/** Read-only diagnostic actions permitted by the built-in transport. */
export type CovenAutomationDefinitionReadRequest =
  | { readonly action: 'coven.automations.definition.list.v1'; readonly includeTombstoned: boolean }
  | { readonly action: 'coven.automations.definition.get.v1'; readonly id: string }
  | { readonly action: 'coven.automations.health'; readonly id: string }
  | { readonly action: 'coven.automations.runs'; readonly id: string; readonly limit: number }
  | {
    readonly action: 'coven.automations.occurrence.list.v1';
    readonly view: CovenAutomationOccurrenceView;
    readonly limit: number;
    readonly automationId?: string;
  }
  | {
    readonly action: 'coven.automations.occurrence.history.v1';
    readonly automationId: string;
    readonly limit: number;
    readonly cursor?: string;
  }
  | { readonly action: 'coven.automations.occurrence.get.v1'; readonly id: string }
  | {
    readonly action: 'coven.automations.run.history.v1';
    readonly automationId: string;
    readonly limit: number;
    readonly occurrenceId?: string;
    readonly cursor?: string;
  }
  | { readonly action: 'coven.automations.run.get.v1'; readonly id: string }
  | { readonly action: 'coven.automations.receipt.get.v1'; readonly id: string }
  | CovenPsycheCheckRequest
  | CovenPsycheReportRequest
  | CovenFiniteRegistrationLookupRequest
  | CovenFiniteRegistrationStatusRequest
  | CovenFiniteRegistrationInspectionRequest
  | CovenFiniteSubjectRequest
  | CovenAutomationEventsRequest;

export function isPsycheOwnerRead(action: string): boolean {
  return action === CHECK_LOOKUP || action === REPORT_LOOKUP || action === FINITE_LOOKUP || action === FINITE_STATUS ||
    action === FINITE_INSPECT || action === FINITE_SUBJECT;
}

/** Finite response budgets for existing read actions. Definition-bearing reads
 * must accommodate documents accepted by the command API and their projections.
 * Capabilities, health and other narrow diagnostic reads retain their own cap. */
export function definitionReadResponseLimit(action: string): number {
  switch (action) {
    case REPORT_LOOKUP:
    case CHECK_LOOKUP: return CHECK_MAX_BYTES;
    case FINITE_LOOKUP: return FINITE_LOOKUP_MAX_BYTES;
    case 'coven.automations.definition.list.v1':
    case 'coven.automations.runs': return 4_194_304;
    case 'coven.automations.definition.get.v1':
    case 'coven.automations.run.get.v1': return 1_048_576;
    case 'coven.automations.events.subscribe.v1': return AUTOMATION_EVENTS_MAX_BYTES;
    case 'coven.automations.occurrence.history.v1':
    case 'coven.automations.run.history.v1': return AUTOMATION_HISTORY_MAX_BYTES;
    default: return 16_384;
  }
}

export function definitionReadFailure(code: string, operation: string): never {
  throw new CovenClientError(normalizeCovenError({ code }, operation));
}

function routine(value: unknown): value is CovenAutomationRoutine {
  if (!object(value) || value.schemaVersion !== 1 ||
    typeof value.status !== 'string' || !['ACTIVE', 'PAUSED', 'DISABLED'].includes(value.status) ||
    value.misfire !== 'latest' || value.overlap !== 'forbid' ||
    !integer(value.timeoutMinutes, 1, 4_294_967_295) ||
    !['id', 'name', 'rrule', 'timezone', 'runtime', 'prompt'].every((key) =>
      typeof value[key] === 'string' && value[key].length > 0) ||
    !['familiarId', 'cwd', 'outputTarget', 'model'].every((key) =>
      !Object.hasOwn(value, key) || typeof value[key] === 'string') ||
    (Object.hasOwn(value, 'tags') && (!Array.isArray(value.tags) ||
      !value.tags.every((tag: unknown) => typeof tag === 'string')))) return false;
  if (!Object.hasOwn(value, 'retry')) return true;
  const retry = value.retry;
  return object(retry) && integer(retry.maxAttempts, 1, 255) &&
    typeof retry.backoffPolicy === 'string' && ['none', 'fixed', 'exponential'].includes(retry.backoffPolicy) &&
    (!Object.hasOwn(retry, 'backoffSeconds') || integer(retry.backoffSeconds, 0, 4_294_967_295)) &&
    (!Object.hasOwn(retry, 'retryableClasses') || (Array.isArray(retry.retryableClasses) &&
      retry.retryableClasses.every((entry: unknown) => typeof entry === 'string' &&
        ['transient_dispatch', 'lease_expired', 'runtime_unavailable'].includes(entry))));
}

export function definitionReadBytes(request: CovenAutomationDefinitionReadRequest | CovenMissionGetRequest): Buffer {
  const invalid = (): never => definitionReadFailure('invalid_options', 'automations.read');
  // Snapshot own data fields so an accessor cannot switch a read into a mutation.
  let descriptors: PropertyDescriptorMap;
  try {
    descriptors = Object.getOwnPropertyDescriptors(request);
  } catch {
    return invalid();
  }
  const own = (key: string): unknown => {
    const descriptor = descriptors[key];
    return descriptor !== undefined && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
  };
  const action = own('action');
  if (action === 'coven.automations.events.subscribe.v1') return eventsRequestBytes(request);
  if (action === 'coven.automations.mission.get.v1') return missionGetBytes(request);
  const keys = Reflect.ownKeys(descriptors);
  if (action === FINITE_SUBJECT) {
    const wire = subjectRequest(request, true);
    return wire === undefined ? invalid() : Buffer.from(JSON.stringify(wire));
  }
  if (action === FINITE_INSPECT) {
    const wire = inspectionRequest(request, true);
    return wire === undefined ? invalid() : Buffer.from(JSON.stringify(wire));
  }
  if (action === FINITE_STATUS) {
    const wire = statusRequest(request);
    return wire === undefined ? invalid() : Buffer.from(JSON.stringify(wire));
  }
  if (action === REPORT_LOOKUP) {
    const adoptionKey = own('adoptionKey');
    const expectedFingerprint = own('expectedFingerprint');
    if (keys.length !== 4 || own('profile') !== REPORT_PROFILE || !checkKey(adoptionKey) || !pinDigest(expectedFingerprint)) return invalid();
    return Buffer.from(JSON.stringify({ action, profile: REPORT_PROFILE, adoptionKey, expectedFingerprint }));
  }
  if (action === CHECK_LOOKUP) {
    const adoptionKey = own('adoptionKey');
    if (keys.length !== 3 || own('profile') !== CHECK_PROFILE || !checkKey(adoptionKey)) return invalid();
    return Buffer.from(JSON.stringify({ action, profile: CHECK_PROFILE, adoptionKey }));
  }
  if (action === FINITE_LOOKUP) {
    const operation = own('operation');
    if (keys.length !== 2 || !finiteOperation(operation)) return invalid();
    return Buffer.from(JSON.stringify({ action, operation }));
  }
  if (action === 'coven.automations.occurrence.list.v1') {
    const view = own('view');
    const limit = own('limit');
    const filtered = Object.hasOwn(descriptors, 'automationId');
    const automationId = own('automationId');
    if (keys.length !== (filtered ? 4 : 3) || !occurrenceView(view) || !integer(limit, 1, 100)) return invalid();
    if (!filtered) return Buffer.from(JSON.stringify({ action, view, limit }));
    if (typeof automationId !== 'string' || automationId.trim().length === 0 ||
      Buffer.byteLength(automationId) > 4_096 || !automationId.isWellFormed()) return invalid();
    return Buffer.from(JSON.stringify({ action, view, limit, automationId: automationId.trim() }));
  }
  if (action === 'coven.automations.occurrence.history.v1') {
    const automationId = own('automationId');
    const limit = own('limit');
    const paged = Object.hasOwn(descriptors, 'cursor');
    const cursor = own('cursor');
    if (keys.length !== (paged ? 4 : 3) || !integer(limit, 1, 100) || (paged && !historyCursor(cursor)) ||
      typeof automationId !== 'string' || automationId.trim().length === 0 ||
      Buffer.byteLength(automationId) > 4_096 || !automationId.isWellFormed()) return invalid();
    return Buffer.from(JSON.stringify({
      action, automationId: automationId.trim(), limit, ...(paged ? { cursor } : {}),
    }));
  }
  if (action === 'coven.automations.run.history.v1') {
    const identifier = (value: unknown): value is string => typeof value === 'string' &&
      value.trim().length > 0 && Buffer.byteLength(value) <= 4_096 && value.isWellFormed();
    const automationId = own('automationId');
    const limit = own('limit');
    const filtered = Object.hasOwn(descriptors, 'occurrenceId');
    const occurrenceId = own('occurrenceId');
    const paged = Object.hasOwn(descriptors, 'cursor');
    const cursor = own('cursor');
    if (keys.length !== 3 + (filtered ? 1 : 0) + (paged ? 1 : 0) || !identifier(automationId) ||
      !integer(limit, 1, 100) || (filtered && !identifier(occurrenceId)) ||
      (paged && !historyCursor(cursor, RUN_HISTORY_CURSOR_MAX_LENGTH))) return invalid();
    return Buffer.from(JSON.stringify({
      action, automationId: automationId.trim(), limit,
      ...(filtered ? { occurrenceId: (occurrenceId as string).trim() } : {}),
      ...(paged ? { cursor } : {}),
    }));
  }
  if (keys.length !== (action === 'coven.automations.runs' ? 3 : 2)) return invalid();
  if (action === 'coven.automations.definition.list.v1' && typeof own('includeTombstoned') === 'boolean') {
    return Buffer.from(JSON.stringify({ action, includeTombstoned: own('includeTombstoned') }));
  }
  const id = own('id');
  if ((action !== 'coven.automations.definition.get.v1' && action !== 'coven.automations.health' &&
    action !== 'coven.automations.runs' && action !== 'coven.automations.occurrence.get.v1' &&
    action !== 'coven.automations.run.get.v1' && action !== 'coven.automations.receipt.get.v1') || typeof id !== 'string' ||
    id.trim().length === 0 || Buffer.byteLength(id) > 4_096 || !id.isWellFormed()) return invalid();
  if (action === 'coven.automations.receipt.get.v1' && !receiptId(id.trim())) return invalid();
  if (action === 'coven.automations.runs') {
    const limit = own('limit');
    if (!integer(limit, 1, 100)) return invalid();
    return Buffer.from(JSON.stringify({ action, id: id.trim(), limit }));
  }
  return Buffer.from(JSON.stringify({ action, id: id.trim() }));
}

export function decodeDefinitionRead(
  status: number,
  bytes: Uint8Array,
  request: CovenAutomationDefinitionReadRequest,
  operation: string,
  expected?: CovenPsycheCheckExpectation | CovenPsycheReportExpectation | CovenFiniteRegistrationExpectation |
    CovenFiniteRegistrationStatusExpectation,
): CovenPsycheCheckHistory | CovenPsycheReportHistory | CovenFiniteRegistrationHistory |
  CovenFiniteRegistrationStatus | CovenFiniteRegistrationInspection |
  CovenFiniteSubjectObservation |
  CovenAutomationDefinitionList | CovenAutomationDefinition | CovenAutomationHealthResult | CovenAutomationRunsResult |
  CovenAutomationOccurrencesResult | CovenAutomationOccurrenceHistoryPage | CovenAutomationOccurrenceResult |
  CovenAutomationRunResult | CovenAutomationRunHistoryPage | CovenAutomationReceiptResult | CovenAutomationEventPage {
  const invalid = (): never => definitionReadFailure('invalid_response', operation);
  let value: unknown;
  try {
    value = parsePolicyJson(bytes, definitionReadResponseLimit(request.action), isPsycheOwnerRead(request.action));
  } catch {
    return invalid();
  }
  if (!object(value) || value.action !== request.action) return invalid();
  if (request.action === FINITE_SUBJECT) {
    const result = finiteSubject(status, value, request);
    if (result === 'authority_required') return definitionReadFailure(result, operation);
    return result ?? invalid();
  }
  if (request.action === FINITE_INSPECT) {
    const observation = finiteInspection(status, value, request);
    if (observation === 'authority_required') return definitionReadFailure(observation, operation);
    return observation ?? invalid();
  }
  if (request.action === FINITE_STATUS) {
    if (expected === undefined || !('ticket' in expected) || !('expectedFingerprint' in expected)) return invalid();
    const snapshot = finiteStatus(status, value, expected);
    if (snapshot === 'authority_required') return definitionReadFailure(snapshot, operation);
    return snapshot ?? invalid();
  }
  if (request.action === REPORT_LOOKUP) {
    if (expected === undefined || !('expectedAgreementRevision' in expected) || expected.adoptionKey !== request.adoptionKey ||
      expected.expectedFingerprint !== request.expectedFingerprint || request.profile !== REPORT_PROFILE) return invalid();
    const history = reportHistory(status, value, expected);
    if (typeof history === 'string') return definitionReadFailure(history, operation);
    return history ?? invalid();
  }
  if (request.action === CHECK_LOOKUP) {
    if (expected === undefined || !('adoptionKey' in expected) || expected.adoptionKey !== request.adoptionKey ||
      request.profile !== CHECK_PROFILE) return invalid();
    const history = checkHistory(status, value, expected);
    if (typeof history === 'string') return definitionReadFailure(history, operation);
    return history ?? invalid();
  }
  if (request.action === FINITE_LOOKUP) {
    if (expected === undefined || !('fingerprint' in expected) || expected.ticket.operation !== request.operation) return invalid();
    const history = finiteHistory(status, value, expected);
    if (history === 'authority_required') return definitionReadFailure(history, operation);
    return history ?? invalid();
  }
  if (request.action === 'coven.automations.events.subscribe.v1') return decodeEvents(status, value, request);
  if (request.action === 'coven.automations.receipt.get.v1') {
    return decodeReceiptRead(status, value, request.id.trim(), operation);
  }
  if (status === 400 && value.ok === false && value.accepted === false &&
    value.status === 'rejected' && typeof value.reason === 'string' &&
    !Object.hasOwn(value, 'event') && !Object.hasOwn(value, 'result')) {
    return definitionReadFailure('action_rejected', operation);
  }
  if (status !== 200 || value.ok !== true || value.accepted !== true || value.status !== 'completed' ||
    Object.hasOwn(value, 'error') || Object.hasOwn(value, 'reason') || Object.hasOwn(value, 'result') ||
    !object(value.event) || value.event.kind !== 'automations.changed' || value.event.action !== request.action ||
    !object(value.event.payload)) return invalid();
  const payload = value.event.payload;
  if (request.action === 'coven.automations.occurrence.list.v1') {
    return occurrencesPayload(payload, request.limit, request.automationId?.trim()) ?? invalid();
  }
  if (request.action === 'coven.automations.occurrence.history.v1') {
    return occurrenceHistoryPayload(payload, request.automationId.trim(), request.limit, request.cursor) ?? invalid();
  }
  if (request.action === 'coven.automations.run.history.v1') {
    return runHistoryPayload(payload, request.automationId.trim(), request.occurrenceId?.trim(), request.limit,
      request.cursor) ?? invalid();
  }
  if (request.action === 'coven.automations.occurrence.get.v1') {
    return occurrencePayload(payload, request.id.trim()) ?? invalid();
  }
  if (request.action === 'coven.automations.run.get.v1') {
    return runPayload(payload, request.id.trim()) ?? invalid();
  }
  if (request.action === 'coven.automations.runs') {
    return runsPayload(payload, request.id.trim(), request.limit) ?? invalid();
  }
  if (request.action === 'coven.automations.health') {
    const health = payload.health;
    if (!object(health) || health.automationId !== request.id.trim() ||
      !integer(health.consecutiveFailures, 0) || !integer(health.consecutiveExhaustions, 0) ||
      !integer(health.maxAttempts, 1, 255) ||
      (health.currentAttempt !== null && !integer(health.currentAttempt, 1)) ||
      !['nextDueAt', 'lastPlannedAt', 'lastStartedAt', 'lastSuccessAt', 'leaseOwner',
        'leaseExpiresAt', 'staleReason', 'retryNotBefore', 'quarantinedAt',
        'quarantineFailureClass', 'quarantineReason'].every((key) =>
        health[key] === null || typeof health[key] === 'string')) return invalid();
    return { health: health as unknown as CovenAutomationHealth };
  }
  if (request.action === 'coven.automations.definition.get.v1') {
    if (payload.routine === null) {
      if (Object.hasOwn(payload, 'revision') || Object.hasOwn(payload, 'tombstonedAt')) return invalid();
      return { routine: null };
    }
    if (!routine(payload.routine) || payload.routine.id !== request.id.trim() || !integer(payload.revision, 1) ||
      (payload.tombstonedAt !== null && typeof payload.tombstonedAt !== 'string')) return invalid();
    return { routine: payload.routine, revision: payload.revision, tombstonedAt: payload.tombstonedAt };
  }
  if (!Array.isArray(payload.routines) || !payload.routines.every(routine) ||
    !object(payload.revisionById) || !object(payload.tombstonedAtById)) return invalid();
  const revisions = payload.revisionById;
  const tombstones = payload.tombstonedAtById;
  const ids = new Set(payload.routines.map((entry: CovenAutomationRoutine) => entry.id));
  if (ids.size !== payload.routines.length || Object.keys(revisions).length !== ids.size ||
    ![...ids].every((id) => Object.hasOwn(revisions, id) && integer(revisions[id], 1)) ||
    !Object.keys(tombstones).every((id) => ids.has(id) && typeof tombstones[id] === 'string') ||
    (!request.includeTombstoned && Object.keys(tombstones).length > 0)) return invalid();
  return {
    routines: payload.routines,
    revisionById: revisions as Record<string, number>,
    tombstonedAtById: tombstones as Record<string, string>,
  };
}
