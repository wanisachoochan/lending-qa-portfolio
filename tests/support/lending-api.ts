// Thin client over the Lending API so tests read as business steps, not HTTP plumbing.
import type { APIRequestContext, APIResponse } from '@playwright/test';

export interface Account {
  id: string;
  customerName: string;
  status: 'ACTIVE' | 'CLOSED';
  creditLimit: number;
  availableLimit: number;
  annualRatePct: number;
  principal: number;
  interestDue: number;
  feesDue: number;
  totalOutstanding: number;
  createdAt: string;
}

export interface Allocation {
  fees: number;
  interest: number;
  principal: number;
}

export interface Repayment {
  repaymentId: string;
  amount: number;
  allocation: Allocation;
  reversed: boolean;
  account: Account;
}

export interface NewAccount {
  customerName?: unknown;
  creditLimit?: unknown;
  annualRatePct?: unknown;
}

let sequence = 0;

/** Test data builder: a valid account request, with any field overridable for negative tests. */
export function accountRequest(overrides: NewAccount = {}): NewAccount {
  sequence += 1;
  return { customerName: `QA Customer ${process.pid}-${sequence}`, creditLimit: 50_000, annualRatePct: 16, ...overrides };
}

export class LendingApi {
  private readonly request: APIRequestContext;

  constructor(request: APIRequestContext) {
    this.request = request;
  }

  // --- raw calls: return the response so tests can assert on status codes and error bodies ---
  createAccountRaw(body: unknown): Promise<APIResponse> {
    return this.request.post('/api/accounts', { data: body });
  }

  getAccountRaw(id: string): Promise<APIResponse> {
    return this.request.get(`/api/accounts/${id}`);
  }

  drawdownRaw(id: string, amount: unknown): Promise<APIResponse> {
    return this.request.post(`/api/accounts/${id}/drawdowns`, { data: { amount } });
  }

  accrueRaw(id: string, days: unknown): Promise<APIResponse> {
    return this.request.post(`/api/accounts/${id}/interest-accruals`, { data: { days } });
  }

  feeRaw(id: string, type: unknown, amount: unknown): Promise<APIResponse> {
    return this.request.post(`/api/accounts/${id}/fees`, { data: { type, amount } });
  }

  repayRaw(id: string, amount: unknown): Promise<APIResponse> {
    return this.request.post(`/api/accounts/${id}/repayments`, { data: { amount } });
  }

  reverseRaw(id: string, repaymentId: string): Promise<APIResponse> {
    return this.request.post(`/api/accounts/${id}/repayments/${repaymentId}/reversal`);
  }

  closeRaw(id: string): Promise<APIResponse> {
    return this.request.post(`/api/accounts/${id}/closure`);
  }

  interestQuoteRaw(principal: number, annualRatePct: number, days: number): Promise<APIResponse> {
    return this.request.get('/api/calculations/interest', { params: { principal, annualRatePct, days } });
  }

  // --- happy-path helpers: fail fast with the response body if setup does not succeed ---
  async openAccount(overrides: NewAccount = {}): Promise<Account> {
    return ok<Account>(await this.createAccountRaw(accountRequest(overrides)));
  }

  async getAccount(id: string): Promise<Account> {
    return ok<Account>(await this.getAccountRaw(id));
  }

  async drawdown(id: string, amount: number): Promise<Account> {
    return (await ok<{ account: Account }>(await this.drawdownRaw(id, amount))).account;
  }

  async accrue(id: string, days: number): Promise<{ interest: number; account: Account }> {
    return ok(await this.accrueRaw(id, days));
  }

  async chargeFee(id: string, amount: number, type = 'COLLECTION'): Promise<Account> {
    return (await ok<{ account: Account }>(await this.feeRaw(id, type, amount))).account;
  }

  async repay(id: string, amount: number): Promise<Repayment> {
    return ok<Repayment>(await this.repayRaw(id, amount));
  }

  async reverse(id: string, repaymentId: string): Promise<Repayment> {
    return ok<Repayment>(await this.reverseRaw(id, repaymentId));
  }
}

async function ok<T>(response: APIResponse): Promise<T> {
  if (!response.ok()) {
    throw new Error(`${response.url()} -> ${response.status()}: ${await response.text()}`);
  }
  return (await response.json()) as T;
}
