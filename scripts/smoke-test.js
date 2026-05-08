const { createCorsPolicy, isAllowedOrigin } = require('../src/cors');

const policy = createCorsPolicy({
  FRONTEND_URL: 'https://studlyf.vercel.app http://localhost:5173',
  ADDITIONAL_CORS_ORIGINS: 'https://custom.onrender.com',
  ALLOW_ORIGIN_REGEX: '^https?://([^.]+\\.)*(holistichealervedika\\.com|onrender\\.com|vercel\\.app|studlyf\\.in)(:\\d+)?$|^https?://(localhost|127\\.0\\.1)(:\\d+)?$'
});

const checks = [
  ['https://app.holistichealervedika.com', true],
  ['https://service.onrender.com', true],
  ['https://demo.vercel.app', true],
  ['https://shop.studlyf.in', true],
  ['http://localhost:3000', true],
  ['http://127.0.0.1:8000', true],
  ['https://evil.com', false],
];

let failed = false;
for (const [origin, expected] of checks) {
  const actual = isAllowedOrigin(origin, policy);
  if (actual !== expected) {
    failed = true;
    console.error(`Mismatch for ${origin}: expected ${expected}, got ${actual}`);
  }
}

if (failed) {
  process.exit(1);
}

console.log('CORS smoke test passed.');
