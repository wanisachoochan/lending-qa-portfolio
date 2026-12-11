// Custom Playwright fixtures: every test gets a typed `api` client and, if it asks for one, a funded account.
import { test as base, expect } from '@playwright/test';
import { LendingApi, type Account } from './lending-api.ts';

interface Fixtures {
  api: LendingApi;
  /** An active account (limit 50,000 THB at 16%) with 10,000 THB drawn down. */
  fundedAccount: Account;
}

export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    await use(new LendingApi(request));
  },
  fundedAccount: async ({ api }, use) => {
    const account = await api.openAccount({ creditLimit: 50_000, annualRatePct: 16 });
    await use(await api.drawdown(account.id, 10_000));
  },
});

export { expect };

/** Asserts an error response: HTTP status plus the machine-readable error code. */
export async function expectError(
  response: { status(): number; json(): Promise<unknown> },
  status: number,
  code: string,
): Promise<void> {
  expect(response.status()).toBe(status);
  const body = (await response.json()) as { error: { code: string } };
  expect(body.error.code).toBe(code);
}
