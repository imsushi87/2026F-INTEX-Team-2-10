/**
 * services/totp.js — 6-digit authenticator-app codes (TOTP, RFC 6238) for staff MFA.
 *
 * WHY built in: TOTP is a short, standard algorithm (HMAC-SHA1 of the current
 * 30-second time step), and Node's crypto module does the hard part. Writing it
 * here avoids a dependency whose API could change, and works with Google
 * Authenticator, Microsoft Authenticator, Authy, 1Password, etc. It needs no
 * email/SMS service, so it costs SR&C nothing and works when a phone has no signal.
 */
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // base32 (RFC 4648), what authenticator apps expect
const STEP_SECONDS = 30;
const DIGITS = 6;

// Bytes -> base32 text, the format authenticator apps use for the secret in the QR code.
function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

// Base32 text -> bytes (ignores spaces and lowercase, so a hand-typed secret still works).
function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret: 20 bytes (160 bits, the RFC's recommended size) = 32 base32 characters. */
function generateSecret() {
  return base32Encode(crypto.randomBytes(20));
}

/** The code for one 30-second time step. */
function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

/**
 * True if `code` matches the current step or one step either side (±30 s), which
 * allows for a phone clock that's slightly off. Compared in constant time.
 */
function verify(secret, code, now = Date.now()) {
  const given = String(code || '').replace(/\s+/g, '');
  if (!secret || !/^\d{6}$/.test(given)) return false;
  const step = Math.floor(now / 1000 / STEP_SECONDS);
  return [-1, 0, 1].some((d) => crypto.timingSafeEqual(Buffer.from(codeAt(secret, step + d)), Buffer.from(given)));
}

/** The otpauth:// link that the setup QR code contains. Shows "SR&C (email)" in the app. */
function otpauthUrl(email, secret) {
  const issuer = 'SR&C';
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

module.exports = { generateSecret, verify, otpauthUrl, codeAt, base32Encode, base32Decode };
