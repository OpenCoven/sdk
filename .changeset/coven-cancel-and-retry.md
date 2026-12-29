---
"@opencoven/coven-client": minor
---

Add `automations.cancelOccurrence(occurrenceId, context, options?)` and
`automations.retryAttempt({ runId, priorAttemptNumber, priorDisposition },
context, options?)`. Each sends one spec command envelope
(`occurrence.cancel.v1`, `attempt.retry.v1`) through the existing `sendCommand`
transport hook, only when the producer advertises it. A cancel that is still
stopping work is a typed `CANCEL_PENDING` refusal: resend a `retryable` one with
the same `adoptionKey`, and otherwise read the occurrence to learn how it ended.
A retry never covers work whose outcome is unknown. `sendCommand` implementations now also receive these two requests.
Requires Coven v0.4.9 or later.
