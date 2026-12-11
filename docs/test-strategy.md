# Test Strategy: Line of Credit Lending API

## 1. Scope

The system under test is a Line of Credit (LOC) API with a small web console. It covers:

| Feature | Endpoint |
|---|---|
| Open account | `POST /api/accounts` |
| Read account | `GET /api/accounts/{id}` |
| Drawdown | `POST /api/accounts/{id}/drawdowns` |
| Interest accrual | `POST /api/accounts/{id}/interest-accruals` |
| Fees | `POST /api/accounts/{id}/fees` |
| Repayment (hierarchy) | `POST /api/accounts/{id}/repayments` |
| Repayment reversal | `POST /api/accounts/{id}/repayments/{rid}/reversal` |
| Closure | `POST /api/accounts/{id}/closure` |
| Interest quote | `GET /api/calculations/interest` |

Out of scope: authentication, persistence across restarts, multi-currency, billing statements.

## 2. Risk-based priorities

Money errors are the highest risk, so they get the deepest coverage.

| Risk | Impact | Coverage |
|---|---|---|
| Interest calculated or rounded wrongly | Customer over/under-charged; GL mismatch | Data-driven calculation tests incl. half-satang boundary (TS + Java) |
| Repayment allocated to the wrong bucket | Interest left unpaid while principal falls | Decision table across every bucket boundary (TS + Java) |
| Reversal does not restore exact state | Balances drift after corrections | Full before/after account comparison |
| Drawdown beyond the credit limit | Credit exposure above approval | Boundary tests at limit and limit + 0.01 |
| Response shape changes silently | Consumers (mobile app, GL feed) break | JSON Schema contract tests, `additionalProperties: false` |
| Slow responses under load | Batch and app timeouts | k6 thresholds: p95 < 300 ms, errors < 1% |

## 3. Test levels and tools

| Level | Tool | Location | Runs in CI |
|---|---|---|---|
| API functional | Playwright `request` (TypeScript) | `tests/api` | Gate 2 |
| Contract | Ajv + shared JSON Schemas | `tests/contract`, `contracts/` | Gate 2 |
| UI end-to-end | Playwright + Page Object Model | `tests/ui` | Gate 2 |
| API functional + contract (second consumer) | REST Assured + JUnit 5 (Java) | `tests-java` | Gate 3 |
| Performance smoke | k6 | `perf/smoke.js` | Gate 4 |

## 4. Test design techniques

| Technique | Where it is applied |
|---|---|
| Equivalence partitioning | Account validation: valid / missing / blank / wrong type / too many decimals |
| Boundary value analysis | Limit 0.01 and 5,000,000 vs 5,000,000.01; rate 0 and 36 vs 36.01; days 1 and 366 vs 0 and 367; drawdown at limit vs limit + 0.01; payoff vs payoff + 0.01 |
| Decision table | Repayment allocation: each row stops in a different bucket (fees, interest, principal) |
| State transition | ACTIVE → CLOSED only with zero balance; CLOSED rejects drawdowns; a repayment can be reversed once |
| Independent oracle | Expected interest worked out by hand (below), never copied from the system's output |

## 5. Expected-value derivations (the test oracle)

Formula: `interest = principal × rate × days / 365`, rounded half-up to 0.01 THB.

| Case | Working | Expected |
|---|---|---|
| 10,000 @ 16%, 1 day | 10,000 × 0.16 / 365 = 4.3835… | 4.38 |
| 10,000 @ 16%, 30 days | 10,000 × 0.16 × 30 / 365 = 131.5068… | 131.51 |
| 10,000 @ 10%, 366 days | 1,000 × 366 / 365 = 1,002.7397… | 1,002.74 |
| 18.25 @ 10%, 1 day | 18.25 × 0.10 / 365 = 0.005 exactly | 0.01 (half rounds up) |
| 18.24 @ 10%, 1 day | 18.24 × 0.10 / 365 = 0.004997… | 0.00 |
| 5,000,000 @ 36%, 366 days | 1,800,000 × 366 / 365 = 1,804,931.5068… | 1,804,931.51 |

**Documented rounding behaviour:** two 15-day accruals (65.75 + 65.75 = 131.50) differ by 0.01 from one 30-day accrual (131.51), because each posting is rounded separately. A test pins this so any change to the posting frequency is a deliberate decision, not a surprise.

## 6. Test data

- Each test creates its own account through the API (builder in `tests/support/lending-api.ts`), so tests are independent and run in parallel.
- The `fundedAccount` fixture provides the common starting state: limit 50,000 at 16% with 10,000 drawn.
- No shared or seeded data, so there is nothing to reset between runs.

## 7. Entry and exit criteria

**Entry:** typecheck passes (Gate 1).

**Exit (all must hold for a merge):**
- 100% of Playwright API, contract and UI tests pass (Gate 2)
- 100% of Java tests pass (Gate 3)
- k6 thresholds met: p95 < 300 ms, failed requests < 1%, checks > 99% (Gate 4)

## 8. Reporting

- Playwright HTML report and JUnit XML, uploaded as CI artifacts and summarised on each run
- Surefire reports for the Java suite
- k6 threshold summary in the job log
