import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseCarrier } from './lib/carrier';
import { mapShiprocketStatus } from './lib/shiprocket';
import { fromCarrier } from './lib/serviceability';
import { awbFromShippingWebhook, webhookTokenMatches } from './lib/shipping-webhook';

/** Which carrier a store books with, and how Shiprocket's statuses land in ours. Pure helpers only. */

const both = { delhivery: true, shiprocket: true };
const none = { delhivery: false, shiprocket: false };

test('SHIPPING_PROVIDER picks the carrier when it is configured', () => {
  assert.equal(chooseCarrier('shiprocket', both), 'shiprocket');
  assert.equal(chooseCarrier('Delhivery ', both), 'delhivery');
  assert.equal(chooseCarrier('shiprocket', { delhivery: true, shiprocket: false }), null, 'never silently swaps carrier');
});

test('none or manual turns booking off even with credentials set', () => {
  assert.equal(chooseCarrier('none', both), null);
  assert.equal(chooseCarrier('manual', both), null);
});

test('unset prefers Shiprocket, then Delhivery, then manual', () => {
  assert.equal(chooseCarrier(undefined, both), 'shiprocket');
  assert.equal(chooseCarrier('', { delhivery: true, shiprocket: false }), 'delhivery');
  assert.equal(chooseCarrier(undefined, none), null);
});

test('Shiprocket status codes map to our delivery statuses', () => {
  assert.equal(mapShiprocketStatus(7, 'DELIVERED'), 'delivered');
  assert.equal(mapShiprocketStatus(17, 'OUT FOR DELIVERY'), 'out_for_delivery');
  assert.equal(mapShiprocketStatus(42, 'PICKED UP'), 'in_transit');
  assert.equal(mapShiprocketStatus(21, 'UNDELIVERED'), 'in_transit', 'an NDR is retried, not failed');
  assert.equal(mapShiprocketStatus(9, 'RTO INITIATED'), 'rto');
  assert.equal(mapShiprocketStatus(12, 'LOST'), 'failed');
});

test('unknown Shiprocket codes fall back to the wording, or leave the order alone', () => {
  assert.equal(mapShiprocketStatus(999, 'RTO Delivered'), 'rto');
  assert.equal(mapShiprocketStatus(null, 'Delivered'), 'delivered');
  assert.equal(mapShiprocketStatus(null, 'Pickup Scheduled'), null);
});

test('serviceability names the carrier that answered', () => {
  const pc = { pin: 751001, city: 'BHUBANESWAR', district: 'Khordha', stateCode: 'Odisha', cod: true, prepaid: true, pickup: true };
  const s = fromCarrier('751001', pc, 'shiprocket');
  assert.equal(s.source, 'shiprocket');
  assert.equal(s.state, 'Odisha', 'Shiprocket answers with state names, not codes');
  assert.equal(fromCarrier('751001', null, 'shiprocket').source, 'shiprocket');
});

test('shipping webhook finds the AWB under any of the names Shiprocket uses', () => {
  assert.equal(awbFromShippingWebhook({ awb: '19041424751540' }), '19041424751540');
  assert.equal(awbFromShippingWebhook({ awb_code: ' SF123456789 ' }), 'SF123456789');
  assert.equal(awbFromShippingWebhook({ awb_number: 77880011 }), '77880011');
  assert.equal(awbFromShippingWebhook({ current_status: 'DELIVERED' }), null, 'panel test call has no AWB');
  assert.equal(awbFromShippingWebhook({ awb: 'x; drop table' }), null, 'junk is not looked up');
  assert.equal(awbFromShippingWebhook(null), null);
});

test('shipping webhook token check fails closed', () => {
  assert.equal(webhookTokenMatches('s3cret-token', 's3cret-token'), true);
  assert.equal(webhookTokenMatches('s3cret-token', 'wrong-token!'), false);
  assert.equal(webhookTokenMatches('s3cret-token', undefined), false);
  assert.equal(webhookTokenMatches('s3cret-token', ['s3cret-token']), false, 'repeated header is refused');
  assert.equal(webhookTokenMatches(null, 'anything'), false, 'unset token refuses every call');
});
