import { Injectable } from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

function base32Decode(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

@Injectable()
export class TotpService {
  /**
   * Generates a 20-byte cryptographically secure random base32 secret.
   */
  generateSecret(): string {
    const bytes = randomBytes(20);
    return base32Encode(bytes);
  }

  /**
   * Builds standard otpauth URI compatible with Google Authenticator, 1Password, Authy.
   */
  generateOtpAuthUri(
    accountName: string,
    issuer: string,
    secret: string,
  ): string {
    const encodedIssuer = encodeURIComponent(issuer);
    const encodedAccount = encodeURIComponent(accountName);
    return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
  }

  /**
   * Computes the 6-digit TOTP code for a given 30-second time-step.
   */
  generateCode(secret: string, timeStep: number): string {
    const key = base32Decode(secret);
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(timeStep));

    const hmac = createHmac('sha1', key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
    const code = (binary % 1000000).toString().padStart(6, '0');
    return code;
  }

  /**
   * Verifies code against secret allowing a clock drift window (default ±1 interval = ±30s).
   */
  verifyCode(secret: string, code: string, window: number = 1): boolean {
    if (!secret || !code || code.length !== 6) return false;
    const cleanCode = code.trim();
    const currentTimeStep = Math.floor(Date.now() / 1000 / 30);

    for (let delta = -window; delta <= window; delta++) {
      if (this.generateCode(secret, currentTimeStep + delta) === cleanCode) {
        return true;
      }
    }
    return false;
  }

  /**
   * Generates 8 alphanumeric emergency backup codes (XXXX-XXXX).
   */
  generateBackupCodes(count: number = 8): string[] {
    const codes: string[] = [];
    for (let i = 0; i < count; i++) {
      const part1 = randomBytes(2).toString('hex').toUpperCase();
      const part2 = randomBytes(2).toString('hex').toUpperCase();
      codes.push(`${part1}-${part2}`);
    }
    return codes;
  }
}
