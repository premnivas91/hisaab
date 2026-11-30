# HISAAB — PHASE 3.5.2.1
## Collection Reconciliation Report

**Date:** 2026-11-25  
**Source Database:** `localhost:27017/hisaab`  

---

### 1. Summary
- **17 Mongoose models** in `BACKEND/src/models/` vs **18 live collections** in `localhost:27017/hisaab`.
- **PASS:** Every existing collection was preserved as-is without renaming, merging, or dropping.

### 2. Discrepancy Resolution
| Collection | Docs | Indexes | Classification & Finding |
| --- | --- | --- | --- |
| `credidentries` | 6 | 1 (`_id_` only) | **Legacy/Typo Collection** — No Mongoose model maps to `credidentries`; active `CreditEntry` model maps to `creditentries` (8 indexes). Preserved as-is. |
| `creditentries` | 2 | 8 | **Active Collection** — Matches `CreditEntry` Mongoose model (`BACKEND/src/models/CreditEntry.ts`). |
| `feedbacks` | 2 | 11 | **Legacy Collection** — Previous `Feedback` model collection (before refactor to `SupportTicket` -> `supporttickets`). Preserved as-is. |
