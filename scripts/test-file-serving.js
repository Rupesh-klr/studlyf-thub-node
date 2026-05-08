#!/usr/bin/env node

/**
 * Test file serving endpoint
 * 
 * Usage:
 *   node scripts/test-file-serving.js
 */

const http = require('http');

const PORT = 3001;
const FILENAME = 'ac801d26-2e4d-42d7-8f4a-ec1a3670be52.png';
const URL = `/uploads/ads/${FILENAME}`;

console.log(`\n🧪 Testing file serving...\n`);
console.log(`Server: http://localhost:${PORT}`);
console.log(`URL: ${URL}\n`);

const options = {
  hostname: 'localhost',
  port: PORT,
  path: URL,
  method: 'GET',
  timeout: 5000
};

const req = http.request(options, (res) => {
  console.log(`Status: ${res.statusCode}`);
  console.log(`Headers:`, res.headers);
  
  if (res.statusCode === 200) {
    console.log(`\n✅ File found! Size: ${res.headers['content-length']} bytes`);
    console.log(`   Content-Type: ${res.headers['content-type']}`);
  } else {
    console.log(`\n❌ Error: Status ${res.statusCode}`);
  }
  
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  
  res.on('end', () => {
    if (res.statusCode !== 200) {
      try {
        const json = JSON.parse(data);
        console.log(`   Message: ${json.detail}`);
      } catch (e) {
        console.log(`   Response: ${data.substring(0, 100)}`);
      }
    }
  });
});

req.on('error', (error) => {
  console.error(`\n❌ Connection failed:`, error.message);
  console.log(`\nMake sure the backend is running:`);
  console.log(`  npm start`);
});

req.on('timeout', () => {
  console.error(`\n❌ Request timeout - backend not responding`);
  req.destroy();
});

req.end();
