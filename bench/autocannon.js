import autocannon from 'autocannon';

const url = process.env.URL || 'http://localhost:3000/payments';
const connections = Number(process.env.C || 200);
const duration = Number(process.env.D || 20);

function run() {
  const instance = autocannon({
    url,
    connections,
    duration,
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': 'fixed-key-123' },
    body: JSON.stringify({ amount: 123 })
  });

  autocannon.track(instance);
}

run();