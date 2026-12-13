# ADR 0004 — 90 + 90 day retention with R2 SSE-C

- Status: accepted
- Date: 2026-12-13

## Context

Events should stop being visible 90 days after they start, but the data should
remain available as a restricted background copy before deletion. The project is
small; encryption must be simple and auditable.

## Decision

- Hide events from the app 90 days after `starts_at`.
- Before hiding, write a JSON snapshot to R2 using SSE-C with AES-256 and a
  64-hex-character key stored as a Worker secret.
- Keep the snapshot for another 90 days, then delete the object and the event's
  live rows with the daily cron.
- If the key is missing/invalid or the write fails, do not hide the event
  (fail-safe).
- Archive objects are never served by the application and contain no raw
  invitation tokens or token hashes.

## Consequences

- Operator must own key custody and rotation; losing the key destroys the
  archive.
- SSE-C is bucket-side encryption with a customer key, not application-level
  AES-GCM. Matching the project size was an explicit decision.
- R2 storage/operation costs apply; a 90-day retention window keeps volume tiny.
- The snapshot is personal data while retained: access is restricted to the
  bucket owner and deletion is part of retention.

## Alternatives

- Application-level AES-256-GCM: more code and key handling for marginal benefit
  at this size; rejected.
- Keep everything in D1 and hide with a flag: simpler, but no durable offline
  record and no deletion boundary; rejected.
- Delete immediately after 90 days: conflicts with the requested archive.
