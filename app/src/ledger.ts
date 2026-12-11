// In-memory Line of Credit (LOC) ledger: drawdowns, interest accrual, fees, repayments, reversals and closure.
import { randomUUID } from 'node:crypto';
import { dailyInterest, type Satang } from './money.ts';

export type AccountStatus = 'ACTIVE' | 'CLOSED';
export type FeeType = 'COLLECTION' | 'LATE_PAYMENT';

export interface Allocation {
  fees: Satang;
  interest: Satang;
  principal: Satang;
}

export interface Account {
  id: string;
  customerName: string;
  creditLimit: Satang;
  annualRateBps: bigint;
  principal: Satang;
  interestDue: Satang;
  feesDue: Satang;
  status: AccountStatus;
  createdAt: string;
}

export interface Repayment {
  id: string;
  accountId: string;
  amount: Satang;
  allocation: Allocation;
  reversed: boolean;
}

export class DomainError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const accounts = new Map<string, Account>();
const repayments = new Map<string, Repayment>();

export function outstanding(a: Account): Satang {
  return a.principal + a.interestDue + a.feesDue;
}

export function available(a: Account): Satang {
  return a.creditLimit - a.principal;
}

export function createAccount(customerName: string, creditLimit: Satang, annualRateBps: bigint): Account {
  const account: Account = {
    id: randomUUID(),
    customerName,
    creditLimit,
    annualRateBps,
    principal: 0n,
    interestDue: 0n,
    feesDue: 0n,
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
  };
  accounts.set(account.id, account);
  return account;
}

export function getAccount(id: string): Account {
  const account = accounts.get(id);
  if (!account) throw new DomainError(404, 'ACCOUNT_NOT_FOUND', `Account ${id} does not exist`);
  return account;
}

function requireActive(a: Account): void {
  if (a.status !== 'ACTIVE') throw new DomainError(409, 'ACCOUNT_CLOSED', 'Account is closed');
}

export function drawdown(id: string, amount: Satang): Account {
  const a = getAccount(id);
  requireActive(a);
  if (amount > available(a)) {
    throw new DomainError(422, 'INSUFFICIENT_LIMIT', 'Drawdown exceeds the available credit limit');
  }
  a.principal += amount;
  return a;
}

export function accrueInterest(id: string, days: bigint): { interest: Satang; account: Account } {
  const a = getAccount(id);
  requireActive(a);
  const interest = dailyInterest(a.principal, a.annualRateBps, days);
  a.interestDue += interest;
  return { interest, account: a };
}

export function chargeFee(id: string, _type: FeeType, amount: Satang): Account {
  const a = getAccount(id);
  requireActive(a);
  a.feesDue += amount;
  return a;
}

/** Repayment hierarchy: fees first, then interest, then principal. */
export function repay(id: string, amount: Satang): Repayment {
  const a = getAccount(id);
  requireActive(a);
  if (amount > outstanding(a)) {
    throw new DomainError(422, 'OVERPAYMENT', 'Repayment exceeds the total outstanding balance');
  }
  let remaining = amount;
  const take = (due: Satang): Satang => {
    const paid = remaining < due ? remaining : due;
    remaining -= paid;
    return paid;
  };
  const allocation: Allocation = { fees: take(a.feesDue), interest: take(a.interestDue), principal: take(a.principal) };
  a.feesDue -= allocation.fees;
  a.interestDue -= allocation.interest;
  a.principal -= allocation.principal;

  const repayment: Repayment = { id: randomUUID(), accountId: a.id, amount, allocation, reversed: false };
  repayments.set(repayment.id, repayment);
  return repayment;
}

/** Reverses a repayment, restoring each bucket exactly as it was allocated. */
export function reverseRepayment(accountId: string, repaymentId: string): Repayment {
  const a = getAccount(accountId);
  requireActive(a);
  const r = repayments.get(repaymentId);
  if (!r || r.accountId !== accountId) {
    throw new DomainError(404, 'REPAYMENT_NOT_FOUND', `Repayment ${repaymentId} does not exist on this account`);
  }
  if (r.reversed) throw new DomainError(409, 'ALREADY_REVERSED', 'Repayment has already been reversed');
  a.feesDue += r.allocation.fees;
  a.interestDue += r.allocation.interest;
  a.principal += r.allocation.principal;
  r.reversed = true;
  return r;
}

export function closeAccount(id: string): Account {
  const a = getAccount(id);
  requireActive(a);
  if (outstanding(a) > 0n) {
    throw new DomainError(409, 'OUTSTANDING_BALANCE', 'Account cannot be closed while a balance is outstanding');
  }
  a.status = 'CLOSED';
  return a;
}
