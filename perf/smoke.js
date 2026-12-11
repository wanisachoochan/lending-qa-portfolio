// k6 performance smoke test: a short load of realistic lending journeys with pass/fail thresholds.
// Run: k6 run perf/smoke.js   (BASE_URL defaults to http://localhost:3100)
import http from 'k6/http';
import { check, group, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3100';
const JSON_HEADERS = { headers: { 'Content-Type': 'application/json' } };

export const options = {
  scenarios: {
    lending_journey: {
      executor: 'ramping-vus',
      stages: [
        { duration: '10s', target: 10 },
        { duration: '20s', target: 10 },
        { duration: '5s', target: 0 },
      ],
    },
  },
  // Quality gate: the CI job fails if any threshold is breached.
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300'],
    'http_req_duration{endpoint:repayment}': ['p(95)<300'],
    checks: ['rate>0.99'],
  },
};

const post = (path, body, endpoint) =>
  http.post(`${BASE_URL}${path}`, JSON.stringify(body), { ...JSON_HEADERS, tags: { endpoint } });

export default function () {
  group('open, draw down, accrue and repay', () => {
    const open = post('/api/accounts', { customerName: `k6 VU ${__VU}`, creditLimit: 50000, annualRatePct: 16 }, 'open');
    check(open, { 'account opened (201)': (r) => r.status === 201 });
    const id = open.json('id');

    check(post(`/api/accounts/${id}/drawdowns`, { amount: 10000 }, 'drawdown'), {
      'drawdown accepted (201)': (r) => r.status === 201,
    });

    const accrual = post(`/api/accounts/${id}/interest-accruals`, { days: 30 }, 'accrual');
    check(accrual, { 'interest is 131.51': (r) => r.json('interest') === 131.51 });

    const repayment = post(`/api/accounts/${id}/repayments`, { amount: 1131.51 }, 'repayment');
    check(repayment, {
      'repayment accepted (201)': (r) => r.status === 201,
      'interest cleared before principal': (r) => r.json('allocation.interest') === 131.51,
    });
  });
  sleep(1);
}
