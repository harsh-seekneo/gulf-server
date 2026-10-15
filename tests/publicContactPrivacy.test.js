import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { maskContactNumber, protectPublicContacts } from '../src/utils/publicContactPrivacy.js';
import leadRoutes from '../src/modules/leads/lead.routes.js';

test('masks the last four digits even when separated, including short numbers', () => {
  assert.equal(maskContactNumber('+971 50 123 4567'), '+971 50 123 XXXX');
  assert.equal(maskContactNumber('+971 50 123 45-67'), '+971 50 123 XX-XX');
  assert.equal(maskContactNumber('123'), 'XXX');
  assert.equal(maskContactNumber(''), '');
  assert.equal(maskContactNumber(null), null);
});

test('guest payloads mask contact fields in every duplicate without mutating the source', () => {
  const phone = '+971501234567';
  const listing = {
    owner: { phone }, ownerDetails: { phone },
    vehicleInfo: { mobileNumber: phone, whatsappNumber: phone, plateNumber: '4567' },
    seller: { phone, phone2: phone, phone3: phone, whatsapp: phone },
    nested: [{ business: { phone } }],
  };
  const response = protectPublicContacts(listing);
  assert.ok(!JSON.stringify(response).includes(phone));
  assert.equal(response.ownerDetails.phone, '+97150123XXXX');
  assert.equal(response.vehicleInfo.plateNumber, '4567');
  assert.equal(listing.owner.phone, phone);
  assert.equal(protectPublicContacts(listing, true), listing);
});

test('both enquiry endpoints reject unauthenticated submissions before validation or database access', async () => {
  const app = express();
  app.use(express.json());
  app.use('/leads', leadRoutes);
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    for (const route of ['listings', 'sellers']) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/leads/${route}/507f1f77bcf86cd799439011`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      assert.equal(response.status, 401);
      assert.match((await response.json()).message, /access token is required/);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
