---
name: ical-parser-sync
description: >-
  Specifications and standards for parsing RFC 5545 iCalendar (.ics), handling CalDAV
  synchronization, RRULE recurring events, timezone offsets, and CRDT data conflict resolution.
  Use when implementing import/export or cloud sync logic in `@blocko/core` or server side.
---

# iCal Parsing & Sync Skill (Blocko)

This skill provides standards for RFC 5545 (iCalendar), recurrence rules (RRULE), timezones, and synchronization logic.

---

## 1. Core Standards & RFC Compliance

- **RFC 5545**: iCalendar (Internet Calendaring and Scheduling Core Object Specification).
- **RFC 4791**: CalDAV (Calendaring Extensions to WebDAV).
- **RFC 5546**: iTIP (iCalendar Transport-Independent Interoperability Protocol).

---

## 2. Key Parsing Rules

1. **RRULE Expansion**:
   - Never expand infinite recurring events into the database indefinitely.
   - Expand recurring instances on-the-fly for the queried time window (e.g. `[queryStart, queryEnd]`), using libraries such as `rrule` in TypeScript.
2. **Timezone Handling**:
   - Always store timestamps internally in UTC (`ISO 8601` or Unix milliseconds).
   - Preserve the original `TZID` property of the event so that daylight saving time changes and local display match user expectations.
3. **UID & Sequence**:
   - Every event must have a globally unique `UID` (UUID v4 + domain suffix, e.g. `c7a1...-99a@blocko.app`).
   - Incremental updates must increment `SEQUENCE` (integer).

---

## 3. Conflict Resolution Strategy (Offline-First)

- Employ **LWW (Last-Write-Wins)** with monotonic client timestamp or **CRDT (Yjs / Automerge)** field-level resolution.
- For CalDAV: Handle `ETag` / `If-Match` headers properly. On 412 Precondition Failed, prompt the user or merge non-conflicting fields automatically.
