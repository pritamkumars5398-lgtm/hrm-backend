export function interpolateTemplate(
  template: string,
  variables: Record<string, any>,
): string {
  if (!template) return '';
  return template.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_, key) => {
    if (key in variables) {
      const val = variables[key];
      return val !== null && val !== undefined ? String(val) : '';
    }
    return `{{${key}}}`;
  });
}

/**
 * Returns mock sample variables for live preview and testing.
 */
export function getSampleVariables(
  overrides?: Record<string, any>,
): Record<string, string> {
  return {
    company_name: 'Alderway Labs',
    admin_name: 'Dr. John Doe',
    plan: 'Gold',
    expiry_date: '08 Dec 2026',
    days_left: '15',
    renew_link: 'https://hrm-smoky.vercel.app/billing',
    amount: '₹34,990',
    ...overrides,
  };
}
