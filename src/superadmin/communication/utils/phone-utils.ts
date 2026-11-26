/**
 * Formats and validates phone numbers to E.164 standard.
 * Specifically handles Indian mobile numbers (10 digits starting with 6-9) and
 * general E.164 international numbers.
 */
export function formatToE164(rawPhone?: string | null): {
  valid: boolean;
  formatted: string;
  reason?: string;
} {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, formatted: '', reason: 'Phone number is empty' };
  }

  // Remove spaces, hyphens, brackets, dots
  const cleaned = rawPhone.replace(/[\s\-().]/g, '').trim();

  // If already starts with +
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1);
    if (!/^\d{7,15}$/.test(digits)) {
      return {
        valid: false,
        formatted: cleaned,
        reason: 'Invalid international E.164 length',
      };
    }
    return { valid: true, formatted: cleaned };
  }

  // If starts with 00 (international access code)
  if (cleaned.startsWith('00')) {
    const digits = cleaned.slice(2);
    if (/^\d{7,15}$/.test(digits)) {
      return { valid: true, formatted: `+${digits}` };
    }
  }

  // If 12 digits starting with 91 (India with country code but no +)
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    const national = cleaned.slice(2);
    if (/^[6-9]\d{9}$/.test(national)) {
      return { valid: true, formatted: `+${cleaned}` };
    }
  }

  // If 11 digits starting with 0 (Indian local trunk prefix e.g. 09876543210)
  if (cleaned.length === 11 && cleaned.startsWith('0')) {
    const national = cleaned.slice(1);
    if (/^[6-9]\d{9}$/.test(national)) {
      return { valid: true, formatted: `+91${national}` };
    }
  }

  // If 10 digits starting with 6,7,8,9 (Indian standard mobile)
  if (cleaned.length === 10 && /^[6-9]\d{9}$/.test(cleaned)) {
    return { valid: true, formatted: `+91${cleaned}` };
  }

  return {
    valid: false,
    formatted: cleaned,
    reason:
      'Number could not be parsed to standard E.164 (expected +<country><number>)',
  };
}

export function isValidEmail(rawEmail?: string | null): boolean {
  if (!rawEmail || typeof rawEmail !== 'string') return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(rawEmail.trim());
}
