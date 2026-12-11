// Repayment hierarchy (fees -> interest -> principal), reversal and account closure.
// The allocation cases form a decision table: each row stops in a different bucket.
import { test, expect, expectError } from '../support/fixtures.ts';
import type { Account, LendingApi } from '../support/lending-api.ts';

/** 10,000 principal + 131.51 interest (30 days @ 16%) + 100 collection fee = 10,231.51 outstanding. */
async function accountWithAllBuckets(api: LendingApi, fundedAccount: Account): Promise<Account> {
  await api.accrue(fundedAccount.id, 30);
  return api.chargeFee(fundedAccount.id, 100);
}

const allocationTable: Array<{ pay: number; fees: number; interest: number; principal: number; why: string }> = [
  { pay: 50, fees: 50, interest: 0, principal: 0, why: 'partial fee only' },
  { pay: 100, fees: 100, interest: 0, principal: 0, why: 'exactly clears fees' },
  { pay: 150, fees: 100, interest: 50, principal: 0, why: 'fees then part of interest' },
  { pay: 231.51, fees: 100, interest: 131.51, principal: 0, why: 'exactly clears fees and interest' },
  { pay: 231.52, fees: 100, interest: 131.51, principal: 0.01, why: 'first satang reaches principal' },
  { pay: 1_231.51, fees: 100, interest: 131.51, principal: 1_000, why: 'fees, interest and part of principal' },
  { pay: 10_231.51, fees: 100, interest: 131.51, principal: 10_000, why: 'full payoff' },
];

test.describe('Repayment hierarchy', () => {
  for (const row of allocationTable) {
    test(`pays ${row.pay} THB -> ${row.why}`, async ({ api, fundedAccount }) => {
      const before = await accountWithAllBuckets(api, fundedAccount);

      const repayment = await api.repay(before.id, row.pay);

      expect(repayment.allocation).toEqual({ fees: row.fees, interest: row.interest, principal: row.principal });
      expect(repayment.account.feesDue).toBe(+(before.feesDue - row.fees).toFixed(2));
      expect(repayment.account.interestDue).toBe(+(before.interestDue - row.interest).toFixed(2));
      expect(repayment.account.principal).toBe(+(before.principal - row.principal).toFixed(2));
      expect(repayment.account.totalOutstanding).toBe(+(before.totalOutstanding - row.pay).toFixed(2));
    });
  }

  test('rejects paying one satang more than the total outstanding', async ({ api, fundedAccount }) => {
    await accountWithAllBuckets(api, fundedAccount);
    await expectError(await api.repayRaw(fundedAccount.id, 10_231.52), 422, 'OVERPAYMENT');
  });

  test('restores the drawn amount to the available limit when principal is repaid', async ({ api, fundedAccount }) => {
    const repayment = await api.repay(fundedAccount.id, 4_000);
    expect(repayment.account.availableLimit).toBe(44_000);
  });
});

test.describe('Repayment reversal', () => {
  test('restores every bucket exactly as it was before the repayment', async ({ api, fundedAccount }) => {
    const before = await accountWithAllBuckets(api, fundedAccount);
    const repayment = await api.repay(before.id, 1_231.51);

    const reversal = await api.reverse(before.id, repayment.repaymentId);

    expect(reversal.reversed).toBe(true);
    expect(reversal.account).toEqual(before);
  });

  test('cannot reverse the same repayment twice', async ({ api, fundedAccount }) => {
    const repayment = await api.repay(fundedAccount.id, 500);
    await api.reverse(fundedAccount.id, repayment.repaymentId);

    await expectError(await api.reverseRaw(fundedAccount.id, repayment.repaymentId), 409, 'ALREADY_REVERSED');
  });

  test("cannot reverse another account's repayment", async ({ api, fundedAccount }) => {
    const repayment = await api.repay(fundedAccount.id, 500);
    const other = await api.openAccount();

    await expectError(await api.reverseRaw(other.id, repayment.repaymentId), 404, 'REPAYMENT_NOT_FOUND');
  });
});

test.describe('Account closure', () => {
  test('is refused while any balance is outstanding', async ({ api, fundedAccount }) => {
    await expectError(await api.closeRaw(fundedAccount.id), 409, 'OUTSTANDING_BALANCE');
  });

  test('succeeds after full payoff, and a closed account accepts no new drawdowns', async ({ api, fundedAccount }) => {
    const before = await accountWithAllBuckets(api, fundedAccount);
    await api.repay(before.id, before.totalOutstanding);

    const closeResponse = await api.closeRaw(before.id);
    expect(closeResponse.status()).toBe(200);
    expect((await closeResponse.json()).status).toBe('CLOSED');

    await expectError(await api.drawdownRaw(before.id, 100), 409, 'ACCOUNT_CLOSED');
  });
});
