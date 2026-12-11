// Account opening: happy path plus input validation (equivalence partitioning + boundary values).
import { test, expect, expectError } from '../support/fixtures.ts';
import { accountRequest } from '../support/lending-api.ts';

test.describe('Open account', () => {
  test('opens an active account with the full limit available and nothing owed', async ({ api }) => {
    const response = await api.createAccountRaw(accountRequest({ creditLimit: 50_000, annualRatePct: 16.5 }));

    expect(response.status()).toBe(201);
    const account = await response.json();
    expect(account).toMatchObject({
      status: 'ACTIVE',
      creditLimit: 50_000,
      availableLimit: 50_000,
      annualRatePct: 16.5,
      principal: 0,
      interestDue: 0,
      feesDue: 0,
      totalOutstanding: 0,
    });
  });

  test('can be read back by id', async ({ api }) => {
    const created = await api.openAccount();
    expect(await api.getAccount(created.id)).toEqual(created);
  });

  test('returns 404 for an unknown account', async ({ api }) => {
    await expectError(await api.getAccountRaw('00000000-0000-0000-0000-000000000000'), 404, 'ACCOUNT_NOT_FOUND');
  });

  test('accepts the boundary values for limit and rate', async ({ api }) => {
    for (const overrides of [
      { creditLimit: 0.01 }, // smallest positive limit
      { creditLimit: 5_000_000 }, // maximum limit
      { annualRatePct: 0 }, // interest-free
      { annualRatePct: 36 }, // maximum rate
    ]) {
      const response = await api.createAccountRaw(accountRequest(overrides));
      expect(response.status(), JSON.stringify(overrides)).toBe(201);
    }
  });

  const invalidRequests: Array<[string, Record<string, unknown>]> = [
    ['missing customer name', { customerName: undefined }],
    ['blank customer name', { customerName: '   ' }],
    ['credit limit of zero', { creditLimit: 0 }],
    ['negative credit limit', { creditLimit: -1 }],
    ['credit limit above maximum', { creditLimit: 5_000_000.01 }],
    ['credit limit with 3 decimals', { creditLimit: 1000.005 }],
    ['credit limit as a string', { creditLimit: '50000' }],
    ['negative rate', { annualRatePct: -0.01 }],
    ['rate above maximum', { annualRatePct: 36.01 }],
    ['rate with 3 decimals', { annualRatePct: 16.555 }],
  ];

  for (const [name, overrides] of invalidRequests) {
    test(`rejects ${name}`, async ({ api }) => {
      await expectError(await api.createAccountRaw(accountRequest(overrides)), 400, 'VALIDATION_ERROR');
    });
  }

  test('rejects a malformed JSON body', async ({ request }) => {
    const response = await request.post('/api/accounts', {
      headers: { 'Content-Type': 'application/json' },
      data: '{"customerName": ',
    });
    await expectError(response, 400, 'MALFORMED_JSON');
  });
});
