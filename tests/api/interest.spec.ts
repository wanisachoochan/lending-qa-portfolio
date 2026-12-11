// Interest calculation: data-driven checks against independently calculated expected values.
// Formula: principal × rate × days / 365, rounded half-up to the satang (0.01 THB).
import { test, expect, expectError } from '../support/fixtures.ts';

interface InterestCase {
  name: string;
  principal: number;
  annualRatePct: number;
  days: number;
  expected: number;
}

// Expected values worked out by hand (see docs/test-strategy.md), not copied from the system under test.
const cases: InterestCase[] = [
  { name: 'one day', principal: 10_000, annualRatePct: 16, days: 1, expected: 4.38 }, // 4.3835…
  { name: 'one 30-day billing cycle', principal: 10_000, annualRatePct: 16, days: 30, expected: 131.51 }, // 131.5068…
  { name: 'full year', principal: 10_000, annualRatePct: 16, days: 365, expected: 1600 },
  { name: 'leap-year length (366 days on a 365 basis)', principal: 10_000, annualRatePct: 10, days: 366, expected: 1002.74 },
  { name: 'exact result, no rounding needed', principal: 100_000, annualRatePct: 18.25, days: 1, expected: 50 },
  { name: 'exactly half a satang rounds UP', principal: 18.25, annualRatePct: 10, days: 1, expected: 0.01 }, // 0.005
  { name: 'just under half a satang rounds DOWN', principal: 18.24, annualRatePct: 10, days: 1, expected: 0 }, // 0.004997…
  { name: 'zero rate', principal: 10_000, annualRatePct: 0, days: 30, expected: 0 },
  { name: 'large principal at maximum rate', principal: 5_000_000, annualRatePct: 36, days: 366, expected: 1_804_931.51 },
];

test.describe('Interest calculation', () => {
  for (const c of cases) {
    test(`${c.name}: ${c.principal} THB @ ${c.annualRatePct}% for ${c.days} days = ${c.expected}`, async ({ api }) => {
      const response = await api.interestQuoteRaw(c.principal, c.annualRatePct, c.days);
      expect(response.status()).toBe(200);
      expect((await response.json()).interest).toBe(c.expected);
    });
  }

  for (const days of [0, 367, 1.5, -1]) {
    test(`rejects days = ${days}`, async ({ api }) => {
      await expectError(await api.interestQuoteRaw(10_000, 16, days), 400, 'VALIDATION_ERROR');
    });
  }
});

test.describe('Interest accrual on an account', () => {
  test('posts accrued interest to interest due without touching principal', async ({ api, fundedAccount }) => {
    const { interest, account } = await api.accrue(fundedAccount.id, 30);

    expect(interest).toBe(131.51);
    expect(account.interestDue).toBe(131.51);
    expect(account.principal).toBe(10_000);
    expect(account.totalOutstanding).toBe(10_131.51);
  });

  test('accrues nothing when no principal is drawn', async ({ api }) => {
    const { id } = await api.openAccount();
    expect((await api.accrue(id, 30)).interest).toBe(0);
  });

  test('does not compound: interest is charged on principal only', async ({ api, fundedAccount }) => {
    await api.accrue(fundedAccount.id, 30);
    const second = await api.accrue(fundedAccount.id, 30);

    expect(second.interest).toBe(131.51); // same as the first cycle, not charged on the 131.51 already due
  });

  test('splitting a period changes the result by rounding (documented behaviour)', async ({ api, fundedAccount }) => {
    // 15 days = 65.7534… -> 65.75, twice = 131.50, but one 30-day accrual = 131.51.
    // Daily vs. per-cycle posting is a classic source of 0.01 differences, so the expectation is pinned here.
    await api.accrue(fundedAccount.id, 15);
    const { account } = await api.accrue(fundedAccount.id, 15);

    expect(account.interestDue).toBe(131.5);
  });
});
