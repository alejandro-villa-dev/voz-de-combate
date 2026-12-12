import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedHost } from '../src/host-guard.js';

test('el juego solo corre en local y en AWS, nunca en GitHub', () => {
  for (const h of ['localhost', '127.0.0.1', '192.168.1.40', 'main.d2o7sezz9dnx0z.amplifyapp.com']) {
    assert.equal(isAllowedHost(h), true, h);
  }
  for (const h of ['alejandro-villa-dev.github.io', 'raw.githubusercontent.com', 'github.com', 'ejemplo.com', 'amplifyapp.com.evil.io',
    'main.d1abc23.amplifyapp.com', 'd111.cloudfront.net', 'main.d2o7sezz9dnx0z.amplifyapp.com.evil.io']) {
    assert.equal(isAllowedHost(h), false, h);
  }
});
