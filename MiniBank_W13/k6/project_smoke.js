import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.PROJECT_BASE_URL || 'http://127.0.0.1:8080';

export const options = {
  vus: 1,
  iterations: 5,
  thresholds: {
    'http_req_duration{name:species_list}': ['p(95)<2000'],
    http_req_failed: ['rate<0.01'],
  },
};

export default function () {
  const response = http.get(`${BASE}/api/species?size=20`, { tags: { name: 'species_list' } });
  check(response, {
    'species list is available': (r) => r.status === 200 && Array.isArray(r.json('content')),
  });
  sleep(1);
}
