// Consumer contract tests: responses must match the JSON Schemas in /contracts exactly.
// additionalProperties:false means a renamed, removed or unexpected field fails the build.
// The Java suite validates against the same schema files, so both consumers share one contract.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Ajv, type ValidateFunction } from 'ajv';
import { test, expect } from '../support/fixtures.ts';
import type { LendingApi } from '../support/lending-api.ts';

const ajv = new Ajv({ allErrors: true });
ajv.addFormat('date-time', (value: string) => !Number.isNaN(Date.parse(value)) && value.includes('T'));

function schema(name: string): ValidateFunction {
  const file = path.join(import.meta.dirname, '..', '..', 'contracts', `${name}.schema.json`);
  return ajv.compile(JSON.parse(readFileSync(file, 'utf-8')));
}

const contracts = {
  account: schema('account'),
  repayment: schema('repayment'),
  interest: schema('interest-calculation'),
  error: schema('error'),
};

function expectToMatch(validate: ValidateFunction, body: unknown): void {
  const valid = validate(body);
  expect(valid, ajv.errorsText(validate.errors, { separator: '\n' })).toBe(true);
}

test.describe('API contract', () => {
  test('POST /api/accounts returns an Account', async ({ api }) => {
    const response = await api.createAccountRaw({ customerName: 'Contract', creditLimit: 1_000, annualRatePct: 12 });
    expect(response.headers()['content-type']).toContain('application/json');
    expectToMatch(contracts.account, await response.json());
  });

  test('GET /api/accounts/{id} returns an Account', async ({ api, fundedAccount }) => {
    expectToMatch(contracts.account, await (await api.getAccountRaw(fundedAccount.id)).json());
  });

  test('POST /repayments returns a Repayment with a valid nested Account', async ({ api, fundedAccount }) => {
    const body = await (await api.repayRaw(fundedAccount.id, 100)).json();
    expectToMatch(contracts.repayment, body);
    expectToMatch(contracts.account, body.account);
  });

  test('POST /repayments/{id}/reversal returns a Repayment', async ({ api, fundedAccount }) => {
    const repayment = await api.repay(fundedAccount.id, 100);
    const body = await (await api.reverseRaw(fundedAccount.id, repayment.repaymentId)).json();
    expectToMatch(contracts.repayment, body);
    expectToMatch(contracts.account, body.account);
  });

  test('GET /api/calculations/interest returns an InterestCalculation', async ({ api }) => {
    expectToMatch(contracts.interest, await (await api.interestQuoteRaw(1_000, 12, 30)).json());
  });

  const errorCases: Array<[string, (api: LendingApi) => Promise<{ json(): Promise<unknown> }>]> = [
    ['400 validation', (api) => api.createAccountRaw({})],
    ['404 not found', (api) => api.getAccountRaw('missing')],
    ['404 unknown route', (api) => api.closeRaw('missing/extra/segments')],
  ];

  for (const [name, call] of errorCases) {
    test(`${name} uses the Error envelope`, async ({ api }) => {
      expectToMatch(contracts.error, await (await call(api)).json());
    });
  }
});
