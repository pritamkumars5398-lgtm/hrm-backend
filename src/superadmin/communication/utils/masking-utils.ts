/**
 * Partially masks recipient emails and phone numbers for privacy in logs.
 * e.g. "john.doe@example.com" -> "jo***@example.com"
 * e.g. "+919876543210" -> "+91 98*** **210"
 */
export function maskRecipient(
  recipient: string,
  channel: 'email' | 'whatsapp',
): string {
  if (!recipient) return '';

  if (channel === 'email' || recipient.includes('@')) {
    const parts = recipient.split('@');
    if (parts.length !== 2) return recipient;
    const [name, domain] = parts;
    if (name.length <= 2) {
      return `${name[0] || '*'}***@${domain}`;
    }
    const visiblePrefix = name.slice(0, 2);
    return `${visiblePrefix}***@${domain}`;
  }

  // Phone number masking
  const cleaned = recipient.replace(/\s+/g, '');
  if (cleaned.length < 8) return cleaned;

  // Preserve country code / first 4-5 chars and last 3 chars
  const prefix = cleaned.slice(0, Math.min(5, cleaned.length - 4));
  const suffix = cleaned.slice(-3);
  return `${prefix}*** **${suffix}`;
}
