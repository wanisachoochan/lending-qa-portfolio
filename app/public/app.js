// Minimal browser client for the Line of Credit API.
const $ = (sel) => document.querySelector(sel);
const thb = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let accountId = null;

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? `Request failed (${res.status})`);
  return data;
}

function render(account) {
  accountId = account.id;
  $('#account').hidden = false;
  $('[data-testid="account-id"]').textContent = account.id.slice(0, 8);
  $('[data-testid="status"]').textContent = account.status;
  $('[data-testid="available-limit"]').textContent = thb(account.availableLimit);
  $('[data-testid="principal"]').textContent = thb(account.principal);
  $('[data-testid="interest-due"]').textContent = thb(account.interestDue);
  $('[data-testid="fees-due"]').textContent = thb(account.feesDue);
  $('[data-testid="total-outstanding"]').textContent = thb(account.totalOutstanding);
}

function onSubmit(formId, handler) {
  $(formId).addEventListener('submit', async (event) => {
    event.preventDefault();
    $('[data-testid="error"]').textContent = '';
    const values = Object.fromEntries(new FormData(event.target));
    try {
      await handler(values);
      event.target.reset();
    } catch (err) {
      $('[data-testid="error"]').textContent = err.message;
    }
  });
}

onSubmit('#open-form', async (v) => {
  render(await call('POST', '/api/accounts', {
    customerName: v.customerName,
    creditLimit: Number(v.creditLimit),
    annualRatePct: Number(v.annualRatePct),
  }));
});

onSubmit('#drawdown-form', async (v) => {
  const res = await call('POST', `/api/accounts/${accountId}/drawdowns`, { amount: Number(v.amount) });
  render(res.account);
});

onSubmit('#accrue-form', async (v) => {
  const res = await call('POST', `/api/accounts/${accountId}/interest-accruals`, { days: Number(v.days) });
  render(res.account);
});

onSubmit('#repay-form', async (v) => {
  const res = await call('POST', `/api/accounts/${accountId}/repayments`, { amount: Number(v.amount) });
  const a = res.allocation;
  $('[data-testid="last-allocation"]').textContent =
    `Allocated — fees ${thb(a.fees)}, interest ${thb(a.interest)}, principal ${thb(a.principal)}`;
  render(res.account);
});
