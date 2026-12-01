import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:3000/api';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const options = {
  stages: [
    { duration: '20s', target: 20 },
    { duration: '1m', target: 20 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    'http_req_duration{name:confirm}': ['p(95)<3000'],
    http_req_failed: ['rate<0.01'],
  },
};

export function setup() {
  const reset = http.post(`${BASE}/test/reset`);
  if (reset.status !== 200) throw new Error('Reset failed');
  const login = http.post(`${BASE}/login`, JSON.stringify({
    username: 'customer02', password: 'MiniBank02',
  }), { headers: JSON_HEADERS });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
  return { token: login.json('token') };
}

export default function (data) {
  const headers = { ...JSON_HEADERS, Authorization: `Bearer ${data.token}` };
  const draft = http.post(`${BASE}/transfers`, JSON.stringify({
    fromAccount: '1000000002', bank: 'MiniBank', toAccount: '1000000001',
    amount: 1000, content: 'Load test',
  }), { headers, tags: { name: 'create' } });
  check(draft, { 'draft created': (r) => (r.status === 200 || r.status === 201) && r.json('status') === 'Draft' });
  if (draft.status !== 200 && draft.status !== 201) return;

  const id = draft.json('id');
  const submit = http.post(`${BASE}/transfers/${id}/submit`, null, { headers, tags: { name: 'submit' } });
  check(submit, { 'OTP requested': (r) => r.status === 200 && r.json('status') === 'Waiting OTP' });
  if (submit.status !== 200) return;

  const confirm = http.post(`${BASE}/transfers/${id}/confirm`, JSON.stringify({ otp: '123456' }),
    { headers, tags: { name: 'confirm' } });
  check(confirm, { 'transfer completed': (r) => r.status === 200 && r.json('status') === 'Completed' });
  sleep(1);
}
