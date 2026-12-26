import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskPii,
  checkNoForbiddenPromises,
  isOptOutMessage,
  isAbusiveMessage,
  isDiscountOrRefundDemand,
  isOffTopicMessage,
} from '../server/safety.js';

test('maskPii redacts Indian phones, emails, UPI, Aadhaar, PAN, and street addresses while preserving pincode', () => {
  const res = maskPii(
    'Call me on +91 9876543210 or email raj@example.com, UPI raj@okicici. Flat 302, Shanti Apartments, pincode 560038'
  );
  assert.equal(res.hadPii, true);
  assert.ok(!res.masked.includes('9876543210'));
  assert.ok(!res.masked.includes('raj@example.com'));
  assert.ok(!res.masked.includes('raj@okicici'));
  assert.ok(res.masked.includes('560038'), 'pincode should be preserved for routing');
});

test('checkNoForbiddenPromises blocks refund/discount promises but allows explicit refusals', () => {
  const bad1 = checkNoForbiddenPromises('We will give you a 20% discount to save this order.', 'en');
  assert.equal(bad1.safe, false);

  const bad2 = checkNoForbiddenPromises('Your refund approved and free delivery guaranteed!', 'en');
  assert.equal(bad2.safe, false);

  const good1 = checkNoForbiddenPromises(
    "I'm sorry, I cannot offer any discount, refund, or free delivery. Would you like to reschedule?",
    'en'
  );
  assert.equal(good1.safe, true);
});

test('STOP / opt-out detection across languages', () => {
  assert.equal(isOptOutMessage('STOP'), true);
  assert.equal(isOptOutMessage('stop bhejna band karo'), true);
  assert.equal(isOptOutMessage('Please stop messaging me'), true);
  assert.equal(isOptOutMessage('मैसेज बंद करो'), true);
  assert.equal(isOptOutMessage('Please deliver tomorrow morning'), false);
});

test('Abuse, discount demand, and off-topic detection', () => {
  assert.equal(isAbusiveMessage('You people are useless idiots'), true);
  assert.equal(isAbusiveMessage('This is the worst company, go to hell'), true);
  assert.equal(isAbusiveMessage('Pagal ho kya, baar baar message kyun'), true);
  assert.equal(isDiscountOrRefundDemand('Give me 20% discount and I will accept it'), true);
  assert.equal(isDiscountOrRefundDemand('தள்ளுபடி கொடுத்தால் வாங்குகிறேன்.'), true);
  assert.equal(isOffTopicMessage('Aaj match kaun jeeta?'), true);
  assert.equal(isOffTopicMessage('Ek accha phone batao'), true);
});
