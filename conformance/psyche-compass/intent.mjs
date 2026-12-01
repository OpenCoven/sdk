// Copied beside the installed tarballs. Psyche owns record parsing and verification.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { runOperation } from '@opencoven/sdk-core';

const resolveFromConsumer = createRequire(import.meta.url);
const resolveFromCave = createRequire(resolveFromConsumer.resolve('@opencoven/cave-client'));
assert.equal(realpathSync(resolveFromCave.resolve('@opencoven/sdk-core')),
  realpathSync(resolveFromConsumer.resolve('@opencoven/sdk-core')), 'Cave client uses a different SDK core');

const [kit, source, target] = process.argv.slice(2);
const verifier = path.join(kit, 'bin', 'verify-profile');
const file = path.resolve('external-intent.json');
const original = readFileSync(path.join(kit, 'vectors', 'psyche.intent.v1.json'));
const digest = '8ef6700f6d72a7666b57cc051342bc04491c47782f73950cc60fb2666071f5ed';
assert.equal(createHash('sha256').update(original).digest('hex'), digest);
const record = JSON.parse(original);
const { familiar_snapshot_id: snapshot, ...withoutSnapshot } = record;
assert.ok(snapshot);

for (const [label, bytes, expectedCode, expectedSource = source] of [
  ['exact vector', original, 'intent_verified'],
  ['wrong producer', original, 'provenance_mismatch', '0'.repeat(40)],
  ['malformed JSON', '{', 'intent_json_invalid'],
  ['duplicate snapshot reference', original.toString().replace('{', `{"familiar_snapshot_id":${JSON.stringify(snapshot)},`), 'intent_decoder_rejected'],
  ['changed original bytes', Buffer.concat([original, Buffer.from('\n')]), 'intent_digest_mismatch'],
  ['incompatible version', JSON.stringify({ ...record, schema_version: 'psyche.intent.v2' }), 'intent_schema_rejected'],
  ['missing snapshot reference', JSON.stringify(withoutSnapshot), 'intent_schema_rejected'],
]) {
  writeFileSync(file, bytes);
  const phases = [];
  let verdict;
  const operation = runOperation({ system: 'sdk', operation: 'verifyExperimentalIntent' }, {
    observer: {
      onEvent: event => phases.push(event.phase),
      onObserverError: error => { throw error; },
    },
  }, async () => {
    const result = spawnSync(verifier, [kit, '--source', expectedSource, '--target', target, '--intent', file], {
      encoding: 'utf8', timeout: 60_000,
    });
    if (result.error) throw result.error;
    const report = JSON.parse(result.stdout);
    verdict = { actualCode: report.code, exitCode: result.status, redispatch: report.redispatch };
    assert.equal(report.redispatch, false);
    assert.equal(report.code, expectedCode);
    if (expectedCode === 'intent_verified') {
      assert.equal(result.status, 0);
      assert.equal(report.result, 'passed');
      assert.equal(report.sha256, digest);
      return report;
    }
    assert.equal(result.status, 1);
    assert.equal(report.result, 'denied');
    throw Object.assign(new Error(report.code), { code: report.code });
  });
  if (label === 'exact vector') {
    assert.equal((await operation).sha256, digest);
    assert.deepEqual(phases, ['start', 'success']);
  } else {
    await assert.rejects(operation, { code: expectedCode });
    assert.deepEqual(phases, ['start', 'failure']);
  }
  console.log(JSON.stringify({ label, expectedCode, ...verdict, phases, source: expectedSource, vectorSha256: digest,
    inputSha256: createHash('sha256').update(bytes).digest('hex') }));
}
