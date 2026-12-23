/**
 * Pure-JS NIST P-256 (secp256r1) ECDSA implementation using BigInt.
 * Shared specification between unit tests (verified against OpenSSL) and gas/Code.gs
 * so Google Apps Script can sign RFC 8292 VAPID ES256 JWTs for lock-screen Web Push
 * without external servers or paid services.
 */

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const A = P - 3n;
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
const GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;

type Point = [bigint, bigint] | null;

function mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function modInv(a: bigint, m: bigint): bigint {
  let t = 0n;
  let newT = 1n;
  let r = m;
  let newR = mod(a, m);
  while (newR !== 0n) {
    const q = r / newR;
    [t, newT] = [newT, t - q * newT];
    [r, newR] = [newR, r - q * newR];
  }
  if (r > 1n) throw new Error('Modular inverse does not exist');
  return t < 0n ? t + m : t;
}

function pointAdd(p1: Point, p2: Point): Point {
  if (!p1) return p2;
  if (!p2) return p1;
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  if (x1 === x2 && mod(y1 + y2, P) === 0n) return null;
  let slope: bigint;
  if (x1 === x2 && y1 === y2) {
    slope = mod((3n * x1 * x1 + A) * modInv(2n * y1, P), P);
  } else {
    slope = mod((y2 - y1) * modInv(x2 - x1, P), P);
  }
  const x3 = mod(slope * slope - x1 - x2, P);
  const y3 = mod(slope * (x1 - x3) - y1, P);
  return [x3, y3];
}

function scalarMult(k: bigint, pt: Point = [GX, GY]): Point {
  let result: Point = null;
  let addend: Point = pt;
  let scalar = mod(k, N);
  while (scalar > 0n) {
    if (scalar & 1n) result = pointAdd(result, addend);
    addend = pointAdd(addend, addend);
    scalar >>= 1n;
  }
  return result;
}

export function bytesToBigInt(bytes: Uint8Array): bigint {
  let v = 0n;
  for (const b of bytes) {
    v = (v << 8n) | BigInt(b);
  }
  return v;
}

export function bigIntTo32Bytes(v: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let cur = v;
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(cur & 0xffn);
    cur >>= 8n;
  }
  return out;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function normalizeP256PrivateKey(seedBytes: Uint8Array): Uint8Array {
  const d = mod(bytesToBigInt(seedBytes), N - 1n) + 1n;
  return bigIntTo32Bytes(d);
}

export function deriveP256PublicKey(privateKeyBytes: Uint8Array): Uint8Array {
  const d = bytesToBigInt(privateKeyBytes);
  if (d <= 0n || d >= N) throw new Error('Private key scalar out of [1, N-1] range');
  const pt = scalarMult(d);
  if (!pt) throw new Error('Invalid private key');
  const pub = new Uint8Array(65);
  pub[0] = 0x04;
  pub.set(bigIntTo32Bytes(pt[0]), 1);
  pub.set(bigIntTo32Bytes(pt[1]), 33);
  return pub;
}

/**
 * Produces a 64-byte IEEE P1363 (r || s) ES256 signature for a pre-hashed 32-byte SHA-256 digest.
 */
export function signP256Digest(
  digest32: Uint8Array,
  privateKeyBytes: Uint8Array,
  nonceBytes: Uint8Array,
): Uint8Array {
  const z = bytesToBigInt(digest32);
  const d = bytesToBigInt(privateKeyBytes);
  const k = mod(bytesToBigInt(nonceBytes), N - 1n) + 1n;
  const pt = scalarMult(k);
  if (!pt) throw new Error('Nonce produced point at infinity');
  const r = mod(pt[0], N);
  if (r === 0n) throw new Error('Invalid r=0');
  let s = mod(modInv(k, N) * (z + r * d), N);
  if (s === 0n) throw new Error('Invalid s=0');
  if (s > N >> 1n) s = N - s; // Low-S canonicalization
  const sig = new Uint8Array(64);
  sig.set(bigIntTo32Bytes(r), 0);
  sig.set(bigIntTo32Bytes(s), 32);
  return sig;
}
