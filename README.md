# Lending QA Portfolio: Line of Credit API

![CI](https://github.com/wanisachoochan/lending-qa-portfolio/actions/workflows/ci.yml/badge.svg)

A quality engineering portfolio built around a realistic **Line of Credit lending API**, the kind of system where an interest result that is out by 0.01 THB is a real defect.

It shows one system tested at several levels, in two languages, behind automated CI quality gates:

| | What | Tools |
|---|---|---|
| 🧪 | API functional tests | Playwright (TypeScript) |
| 📜 | Contract tests against shared JSON Schemas | Ajv (TypeScript) + REST Assured (Java) |
| 🖥️ | UI end-to-end tests with the Page Object Model | Playwright |
| ☕ | Second API suite, data-driven | Java 21, JUnit 5, REST Assured, AssertJ |
| ⚡ | Performance smoke test with pass/fail thresholds | k6 |
| 🚦 | CI pipeline with 4 quality gates | GitHub Actions |

## The system under test

A small Node.js/TypeScript API (`app/`) for a revolving Line of Credit:

- **Drawdowns** against a credit limit
- **Interest accrual**: simple daily interest, actual/365, rounded half-up to the satang
- **Fees** (collection, late payment)
- **Repayment hierarchy**: fees → interest → principal
- **Repayment reversal** that restores every bucket exactly
- **Closure**, allowed only once the balance is zero

Money is held as integer satang internally, so floating-point error cannot affect balances.

## What the tests prove

- **Calculations are right, not just stable.** Expected interest values are worked out by hand ([test strategy §5](docs/test-strategy.md#5-expected-value-derivations-the-test-oracle)), including the exact half-satang rounding boundary.
- **Every bucket boundary in the repayment hierarchy** is covered by a decision table, down to the first satang that reaches principal.
- **Reversals restore the account byte-for-byte.**
- **The API contract is enforced for two consumers.** TypeScript and Java validate against the same files in `contracts/`, and any unexpected field fails the build.
- **The tests catch real bugs.** Deliberately breaking the code (rounding changed to truncation, or principal paid before interest) makes the suites fail.
- **Boundaries are tested on both sides:** limit vs limit + 0.01, payoff vs payoff + 0.01, days 1/366 vs 0/367.

See [docs/test-strategy.md](docs/test-strategy.md) for risks, techniques, test data approach and exit criteria.

## Run it locally

Requirements: Node.js 24+, Java 21+ and Maven (for the Java suite), k6 (optional).

```bash
npm install
npx playwright install chromium

npm test              # Playwright: API + contract + UI (starts the API automatically)
npm run test:api      # API + contract only
npm run test:ui       # UI only
npm run report        # open the HTML report
```

Java suite and k6 (the API must be running):

```bash
PORT=3100 npm start          # in one terminal
npm run test:java            # in another
k6 run perf/smoke.js
```

Point any suite at another environment with `BASE_URL=https://… npm test` or `mvn test -Dapi.baseUrl=https://…`.

## CI quality gates

| Gate | Job | Fails the build when |
|---|---|---|
| 1 | Typecheck | Any TypeScript error |
| 2 | Playwright | Any API, contract or UI test fails |
| 3 | Java | Any REST Assured test fails |
| 4 | k6 | p95 ≥ 300 ms, error rate ≥ 1% or checks < 99% |

Gates 2–4 run in parallel after Gate 1. Reports are uploaded as artifacts on every run.

## Project structure

```
app/                 API under test (Node.js + TypeScript) and web console
contracts/           JSON Schemas shared by the TypeScript and Java contract tests
tests/api/           Playwright API tests
tests/contract/      Playwright contract tests
tests/ui/            Playwright UI tests + page objects
tests/support/       API client, test data builders, fixtures
tests-java/          Java 21 / JUnit 5 / REST Assured suite
perf/                k6 performance smoke test
docs/                Test strategy
.github/workflows/   CI pipeline
```

## About

Built by **Wanisa Choochan**, Senior QA Engineer with 5+ years testing digital lending and core banking systems.
[LinkedIn](https://www.linkedin.com/in/wanisa-choochan) · [GitHub](https://github.com/wanisachoochan)
