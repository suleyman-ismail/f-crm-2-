import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  base64UrlEncode,
  deriveP256PublicKey,
  normalizeP256PrivateKey,
  signP256Digest,
} from '@/domain/vapidCrypto';

describe('Pure-JS NIST P-256 ECDSA VAPID Signer (verified against OpenSSL)', () => {
  it('produces valid ES256 JWT signatures verifiable by Node crypto', () => {
    const privateKeyBytes = normalizeP256PrivateKey(crypto.randomBytes(32));
    const pubUncompressed = deriveP256PublicKey(privateKeyBytes);
    expect(pubUncompressed.length).toBe(65);
    expect(pubUncompressed[0]).toBe(0x04);

    // Import our derived uncompressed public key into OpenSSL via JWK
    const x = base64UrlEncode(pubUncompressed.slice(1, 33));
    const y = base64UrlEncode(pubUncompressed.slice(33, 65));
    const keyObject = crypto.createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x, y },
      format: 'jwk',
    });

    const signingInput = Buffer.from('eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL2ZjbS5nb29nbGVhcGlzLmNvbSJ9');
    const digest = crypto.createHash('sha256').update(signingInput).digest();
    const nonce = crypto.randomBytes(32);

    const sigP1363 = signP256Digest(digest, privateKeyBytes, nonce);
    expect(sigP1363.length).toBe(64);

    const valid = crypto.verify(
      'sha256',
      signingInput,
      { key: keyObject, dsaEncoding: 'ieee-p1363' },
      sigP1363,
    );
    expect(valid).toBe(true);
  });
});
