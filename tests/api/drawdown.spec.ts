// Drawdowns against the credit limit: boundary value analysis around the available limit.
import { test, expect, expectError } from '../support/fixtures.ts';

test.describe('Drawdown', () => {
  test('reduces the available limit and increases principal', async ({ api }) => {
    const { id } = await api.openAccount({ creditLimit: 50_000 });

    const account = await api.drawdown(id, 12_345.67);

    expect(account.principal).toBe(12_345.67);
    expect(account.availableLimit).toBe(37_654.33);
    expect(account.totalOutstanding).toBe(12_345.67);
  });

  test('supports multiple drawdowns on the same account', async ({ api }) => {
    const { id } = await api.openAccount({ creditLimit: 50_000 });

    await api.drawdown(id, 10_000);
    await api.drawdown(id, 15_000.5);
    const account = await api.drawdown(id, 0.01);

    expect(account.principal).toBe(25_000.51);
    expect(account.availableLimit).toBe(24_999.49);
  });

  test('allows drawing exactly the available limit', async ({ api }) => {
    const { id } = await api.openAccount({ creditLimit: 50_000 });
    await api.drawdown(id, 30_000);

    const account = await api.drawdown(id, 20_000);

    expect(account.availableLimit).toBe(0);
  });

  test('rejects drawing one satang more than the available limit', async ({ api }) => {
    const { id } = await api.openAccount({ creditLimit: 50_000 });
    await api.drawdown(id, 30_000);

    await expectError(await api.drawdownRaw(id, 20_000.01), 422, 'INSUFFICIENT_LIMIT');
    expect((await api.getAccount(id)).principal).toBe(30_000); // rejected drawdown leaves no trace
  });

  for (const amount of [0, -100, 100.001, 'abc', null]) {
    test(`rejects invalid amount ${JSON.stringify(amount)}`, async ({ api, fundedAccount }) => {
      await expectError(await api.drawdownRaw(fundedAccount.id, amount), 400, 'VALIDATION_ERROR');
    });
  }

  test('returns 404 for an unknown account', async ({ api }) => {
    await expectError(await api.drawdownRaw('no-such-account', 100), 404, 'ACCOUNT_NOT_FOUND');
  });
});
