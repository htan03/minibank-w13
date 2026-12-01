// Smoke test: 1 virtual user, 5 iterations. Checks that the script and the API work before a load test.
// Run (the API must be running): k6 run k6/smoke.js
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:3000/api";

export const options = {
  vus: 1,
  iterations: 5,
  thresholds: {
    http_req_failed: ["rate<0.01"],      // fewer than 1% errors
    http_req_duration: ["p(95)<500"],    // 95% of requests below 500 ms
  },
};

export function setup() {
  http.post(`${BASE}/test/reset`);   // start from the data in Appendix B
}

export default function () {
  const login = http.post(`${BASE}/login`, JSON.stringify({ username: "customer01", password: "MiniBank01" }),
    { headers: { "Content-Type": "application/json" } });
  check(login, { "login: status 200": (r) => r.status === 200 });

  const res = http.get(`${BASE}/accounts`, { headers: { Authorization: `Bearer ${login.json("token")}` } });
  check(res, { "accounts: status 200": (r) => r.status === 200 });
}
