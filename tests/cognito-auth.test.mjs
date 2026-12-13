// Login con Cognito: lectura de tokens sin exponerlos y estado sin configurar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeJwt, isAuthConfigured, currentUser, accessToken } from '../src/auth/cognito-auth.js';
import { AUTH } from '../src/config.js';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

test('lee el correo del token de ID (con acentos) y rechaza basura', () => {
  const tok = `${b64({ alg: 'none' })}.${b64({ email: 'piloto.josé@ejemplo.com', sub: 'abc' })}.firma`;
  assert.equal(decodeJwt(tok).email, 'piloto.josé@ejemplo.com');
  assert.equal(decodeJwt('no-es-un-token'), null);
  assert.equal(decodeJwt(''), null);
});

test('sin sesión no hay usuario ni token; los datos públicos de Cognito no incluyen secretos', () => {
  assert.equal(currentUser(), null);
  assert.equal(accessToken(), null);
  assert.equal(AUTH.region, 'us-east-2');
  assert.match(AUTH.userPoolId, /^us-east-2_/);
  assert.ok(!('clientSecret' in AUTH), 'una app web nunca lleva client secret');
  assert.equal(isAuthConfigured(), Boolean(AUTH.domain));
});
