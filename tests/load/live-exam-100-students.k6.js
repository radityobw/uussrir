import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 100,
  iterations: 100,
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE_URL = __ENV.APP_BASE_URL || 'http://127.0.0.1:8080';
const ROOM_PIN = __ENV.ROOM_PIN || '849217';
const SESSION_ID = __ENV.LIVE_SESSION_ID || 'preview-live-session';

export default function () {
  const headers = {
    'Content-Type': 'application/json',
    Origin: BASE_URL,
    'X-Forwarded-For': `10.50.${Math.floor(__VU / 250) + 1}.${(__VU % 250) + 1}`,
  };

  const joinRes = http.post(
    `${BASE_URL}/api/v1/live-sessions/join`,
    JSON.stringify({ roomPin: ROOM_PIN, guestName: `Siswa Uji ${__VU}` }),
    { headers }
  );
  check(joinRes, { 'join status 201': (r) => r.status === 201 });
  if (joinRes.status !== 201) return;

  const joined = joinRes.json();
  const attemptId = joined.attempt.id;
  const participantToken = joined.participantToken;

  const stuHeaders = {
    'Content-Type': 'application/json',
    Origin: BASE_URL,
    'X-Participant-Token': participantToken,
  };

  sleep(0.2);

  const saveRes = http.patch(
    `${BASE_URL}/api/v1/attempts/${attemptId}/answers`,
    JSON.stringify({ answers: [{ questionId: 'q1', payload: 'b' }] }),
    { headers: stuHeaders }
  );
  check(saveRes, { 'autosave status 200': (r) => r.status === 200 });

  const hbRes = http.post(
    `${BASE_URL}/api/v1/attempts/${attemptId}/heartbeat`,
    JSON.stringify({ events: [] }),
    { headers: stuHeaders }
  );
  check(hbRes, { 'heartbeat status 200': (r) => r.status === 200 });

  const subRes = http.post(
    `${BASE_URL}/api/v1/attempts/${attemptId}/submit`,
    JSON.stringify({}),
    { headers: stuHeaders }
  );
  check(subRes, { 'submit status 200': (r) => r.status === 200 });

  if (__VU === 1) {
    const snapRes = http.get(`${BASE_URL}/api/v1/live-sessions/${SESSION_ID}/stream?view=student&snapshot=1`);
    check(snapRes, { 'stream snapshot reachable': (r) => r.status === 200 || r.status === 404 });
  }
}
