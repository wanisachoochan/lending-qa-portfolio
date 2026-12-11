// HTTP API for the Line of Credit ledger. Run with: npm start  (Node 24 runs TypeScript directly)
import express, { type NextFunction, type Request, type Response } from 'express';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as ledger from './ledger.ts';
import { dailyInterest, pctToBps, toSatang, toThb } from './money.ts';

const MAX_CREDIT_LIMIT = 5_000_000; // THB
const MAX_RATE_PCT = 36;
const FEE_TYPES: ledger.FeeType[] = ['COLLECTION', 'LATE_PAYMENT'];

function invalid(message: string): never {
  throw new ledger.DomainError(400, 'VALIDATION_ERROR', message);
}

/** A positive THB amount with at most 2 decimals. */
function amountField(value: unknown, field: string, max?: number): bigint {
  if (typeof value !== 'number' || !Number.isFinite(value)) invalid(`${field} must be a number`);
  if (value <= 0) invalid(`${field} must be greater than 0`);
  if (max !== undefined && value > max) invalid(`${field} must not exceed ${max}`);
  const satang = toSatang(value);
  if (satang === null) invalid(`${field} must have at most 2 decimal places`);
  return satang;
}

function daysField(value: unknown): bigint {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 366) {
    invalid('days must be an integer between 1 and 366');
  }
  return BigInt(value);
}

function rateField(value: unknown): bigint {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_RATE_PCT) {
    invalid(`annualRatePct must be a number between 0 and ${MAX_RATE_PCT}`);
  }
  const bps = pctToBps(value);
  if (bps === null) invalid('annualRatePct must have at most 2 decimal places');
  return bps;
}

function accountView(a: ledger.Account) {
  return {
    id: a.id,
    customerName: a.customerName,
    status: a.status,
    creditLimit: toThb(a.creditLimit),
    availableLimit: toThb(ledger.available(a)),
    annualRatePct: Number(a.annualRateBps) / 100,
    principal: toThb(a.principal),
    interestDue: toThb(a.interestDue),
    feesDue: toThb(a.feesDue),
    totalOutstanding: toThb(ledger.outstanding(a)),
    createdAt: a.createdAt,
  };
}

function repaymentView(r: ledger.Repayment, a: ledger.Account) {
  return {
    repaymentId: r.id,
    amount: toThb(r.amount),
    allocation: {
      fees: toThb(r.allocation.fees),
      interest: toThb(r.allocation.interest),
      principal: toThb(r.allocation.principal),
    },
    reversed: r.reversed,
    account: accountView(a),
  };
}

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/calculations/interest', (req, res) => {
    const principal = amountField(Number(req.query.principal), 'principal');
    const bps = rateField(Number(req.query.annualRatePct));
    const days = daysField(Number(req.query.days));
    res.json({ interest: toThb(dailyInterest(principal, bps, days)) });
  });

  app.post('/api/accounts', (req, res) => {
    const { customerName, creditLimit, annualRatePct } = req.body ?? {};
    if (typeof customerName !== 'string' || customerName.trim() === '') invalid('customerName is required');
    const account = ledger.createAccount(
      customerName.trim(),
      amountField(creditLimit, 'creditLimit', MAX_CREDIT_LIMIT),
      rateField(annualRatePct),
    );
    res.status(201).json(accountView(account));
  });

  app.get('/api/accounts/:id', (req, res) => {
    res.json(accountView(ledger.getAccount(req.params.id)));
  });

  app.post('/api/accounts/:id/drawdowns', (req, res) => {
    const amount = amountField(req.body?.amount, 'amount');
    const account = ledger.drawdown(req.params.id, amount);
    res.status(201).json({ amount: toThb(amount), account: accountView(account) });
  });

  app.post('/api/accounts/:id/interest-accruals', (req, res) => {
    const { interest, account } = ledger.accrueInterest(req.params.id, daysField(req.body?.days));
    res.status(201).json({ days: req.body.days, interest: toThb(interest), account: accountView(account) });
  });

  app.post('/api/accounts/:id/fees', (req, res) => {
    const type = req.body?.type;
    if (!FEE_TYPES.includes(type)) invalid(`type must be one of ${FEE_TYPES.join(', ')}`);
    const amount = amountField(req.body?.amount, 'amount');
    const account = ledger.chargeFee(req.params.id, type, amount);
    res.status(201).json({ type, amount: toThb(amount), account: accountView(account) });
  });

  app.post('/api/accounts/:id/repayments', (req, res) => {
    const repayment = ledger.repay(req.params.id, amountField(req.body?.amount, 'amount'));
    res.status(201).json(repaymentView(repayment, ledger.getAccount(req.params.id)));
  });

  app.post('/api/accounts/:id/repayments/:repaymentId/reversal', (req, res) => {
    const repayment = ledger.reverseRepayment(req.params.id, req.params.repaymentId);
    res.json(repaymentView(repayment, ledger.getAccount(req.params.id)));
  });

  app.post('/api/accounts/:id/closure', (req, res) => {
    res.json(accountView(ledger.closeAccount(req.params.id)));
  });

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ledger.DomainError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: { code: 'MALFORMED_JSON', message: 'Request body is not valid JSON' } });
      return;
    }
    console.error(err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' } });
  });

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`Lending API listening on http://localhost:${port}`));
}
