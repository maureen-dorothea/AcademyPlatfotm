# TEST_READY — E2E Test Suite Ready for M4 Execution

**Status**: **READY** (Iteration 2 Verification Gate: **PASS** — 2/2 Reviewers APPROVE, 2/2 Challengers PASS, Forensic Auditor CLEAN)
**Spec Reference**: `/home/antigravity/TEST_INFRA.md`
**Suite Location**: `/home/antigravity/tests/e2e/` (30 `.mjs` files: 6 helpers + 24 test files across Tiers 1–4, zero skips/todos, 100% opaque-box)

---

## 1. Exact Test Runner Commands

Run tiers progressively (or all at once) from `/home/antigravity`:

| Scope | Command |
|---|---|
| **Tier 1 (Feature Coverage F1–F18)** | `npm --prefix /home/antigravity/tests/e2e run test:tier1` |
| **Tier 2 (Boundary, Negative & Security)** | `npm --prefix /home/antigravity/tests/e2e run test:tier2` |
| **Tier 3 (Cross-Feature Pairwise)** | `npm --prefix /home/antigravity/tests/e2e run test:tier3` |
| **Tier 4 (Real-World PT. IKPP Scenarios)** | `npm --prefix /home/antigravity/tests/e2e run test:tier4` |
| **Full E2E Suite (Tiers 1–4)** | `npm --prefix /home/antigravity/tests/e2e test` |

> **Server Modes**:
> - **Auto-Spawn Isolated Mode (default)**: Spawns the built app server on an ephemeral `127.0.0.1` port with an isolated `/tmp/ikpp-e2e-*/test.sqlite` database (`DB_CLIENT=sqlite`, `NODE_ENV=test`, `ALLOW_TEST_CLOCK=true`, `ENABLE_TEST_CLOCK=true`, `N8N_API_KEY=ikpp-e2e-n8n-key`) and cleans up automatically.
> - **External Server Mode**: Set `E2E_BASE_URL=http://127.0.0.1:<port>` to run against an already-running server instance.

---

## 2. Coverage Summary Table

| Tier | Directory | Files | Scope & Gating Criteria |
|---|---|---|---|
| **Tier 1** | `tests/e2e/tier1/` | 11 | Isolated happy-path coverage of 100% of Features **F1–F18** (docs, Docker/n8n, Auth/RBAC/Delegation, SAP HR Sync, RATT/n8n, Day-of-Training, Split Check-In/Exit, L3 & TEI, Approvals/Signatures, ATC/SAP `.xlsx`, Compliance Modules, Industrial UI & Client-Side `pdf-lib`) |
| **Tier 2** | `tests/e2e/tier2/` | 4 | 17 boundary, negative & security corner cases (`T2-01`..`T2-17`: forced password change, cross-section RBAC, expired delegation, n8n API key, Min-10 QR window `+9m59s` vs `+10m00s`, duplicate RFID/QR, tampered HMAC, L2 `69` vs `70`, exact TEI bands, ATC `69/70`, Q4 Retraining rollover, unsigned signature refusal, JML resignation cascade) |
| **Tier 3** | `tests/e2e/tier3/` | 5 | 5 cross-feature stateful pairwise workflows (`T3-01`..`T3-05`: SAP Sync → JML Cascade; Attendance → Dual-State TEI; Quick Swap → Check-In → Approval → Signed `DR/FM/05` PDF; Delegation → Cross-Section RBAC → Approval Audit; Reschedule → Approval → Signed `DR/FM/08` PDF) |
| **Tier 4** | `tests/e2e/tier4/` | 4 | 4 end-to-end real-world PT. IKPP mill scenarios (Scenario A: Shift-Training Lifecycle → Multi-Page Signed One-Click Audit Package PDF; Scenario B: ATC Batch → Validated SAP HR `.xlsx`; Scenario C: External Training → Q4 Retraining + *Ikatan Dinas* Bond + Resignation Alert; Scenario D: SIO Boiler Statutory Cert Matrix + Vendor Quotes + Resignation Gap) |
| **Total** | `tests/e2e/` | **24 test files (+6 helpers)** | **100% pass rate required in M4**, 0 skipped tests, 0 browser console/page errors |

---

## 3. Feature Checklist (F1–F18)

- [x] **F1**: 3-PoV Architecture & M365 Bottleneck Analysis (`t1_01_docs_and_infra.test.mjs`)
- [x] **F2**: Multi-Option Alternatives & Migration Blueprint (`t1_01_docs_and_infra.test.mjs`)
- [x] **F3**: On-Prem Docker Compose & n8n Workflows (`t1_01_docs_and_infra.test.mjs`)
- [x] **F4**: HRIS Governance & ID Spec Docs (`t1_01_docs_and_infra.test.mjs`)
- [x] **F5**: Auth, RBAC & Time-Bound Delegation (`t1_02`, `t2_01`, `t3_04`, `t4_01`)
- [x] **F6**: Master Employee Sync (SAP HR CSV/XLSX) (`t1_03`, `t2_04`, `t3_01`, `t4_01`–`t4_04`)
- [x] **F7**: RATT Scheduling & Tiered Cadence + n8n Digest (`t1_04`, `t2_01`, `t3_01`, `t3_04`, `t4_01`, `t4_03`, `t4_04`)
- [x] **F8**: Day-of-Training Resilience (`t1_05`, `t2_02`, `t3_02`, `t3_03`, `t3_05`, `t4_01`)
- [x] **F9**: Split Start Check-In — RFID & Min-10 QR (`t1_06`, `t2_02`, `t3_02`, `t3_03`, `t4_01`)
- [x] **F10**: Split Exit QR — L1 Reaction + L2 Post-Test (`t1_06`, `t2_02`, `t2_03`, `t3_02`, `t4_01`)
- [x] **F11**: 60-Day L3 & Dual-State TEI Engine (`t1_07`, `t2_03`, `t3_02`, `t4_01`)
- [x] **F12**: Authenticated Approval Logs & Signatures (`t1_08`, `t2_04`, `t3_03`, `t3_04`, `t3_05`, `t4_01`)
- [x] **F13**: ATC Bulk Input & SAP HR `.xlsx` Export (`t1_09`, `t2_04`, `t4_02`)
- [x] **F14**: JML-Aware Regulatory Cert Matrix & Vendors (`t1_10`, `t2_04`, `t3_01`, `t4_04`)
- [x] **F15**: Retraining / Knowledge Sharing Tracker (`t1_10`, `t2_04`, `t4_03`)
- [x] **F16**: Service Bonds (*Ikatan Dinas*) Tracker (`t1_10`, `t2_04`, `t3_01`, `t4_03`)
- [x] **F17**: High-Contrast Anti-AI-Slop Industrial UI (`t1_11`, `t4_01`)
- [x] **F18**: Client-Side Audit PDF & One-Click Package (`t1_11`, `t2_04`, `t3_03`, `t3_05`, `t4_01`)
