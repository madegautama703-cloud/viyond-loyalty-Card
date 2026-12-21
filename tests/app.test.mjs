import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyN8nWebhookResponse as classify } from '../lib/kasir-submit.ts';

test('accepted does not mean stamps were saved', () => {
  assert.equal(classify(202, '{"status":"accepted"}').status, 'pending');
  assert.equal(classify(200, 'Workflow was started').confirmed, false);
});

test('confirmed stamps are read from a webhook array', () => {
  const result = classify(200, '[{"status":"confirmed","Total_Stempel":"4"}]');
  assert.equal(result.confirmed, true);
  assert.equal(result.confirmedStamps, 4);
});

test('a failed HTTP request cannot confirm stamps', () => {
  assert.equal(classify(500, '{"status":"confirmed"}').status, 'failed');
});
