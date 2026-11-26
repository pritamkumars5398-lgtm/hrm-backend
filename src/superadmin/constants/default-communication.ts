export interface DefaultReminderRuleDef {
  name: string;
  daysBefore: number;
  channels: string[];
  isActive: boolean;
  event: string;
}

export const DEFAULT_REMINDER_RULES: DefaultReminderRuleDef[] = [
  {
    name: '15 Days Before Expiry',
    daysBefore: 15,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expiring_soon',
  },
  {
    name: '7 Days Before Expiry',
    daysBefore: 7,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expiring_soon',
  },
  {
    name: '3 Days Before Expiry',
    daysBefore: 3,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expiring_soon',
  },
  {
    name: '1 Day Before Expiry',
    daysBefore: 1,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expiring_soon',
  },
  {
    name: 'On Expiry Day',
    daysBefore: 0,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expiry_day',
  },
  {
    name: '1 Day After Expiry (Grace Period)',
    daysBefore: -1,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expired',
  },
  {
    name: '3 Days After Expiry (Grace Period)',
    daysBefore: -3,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expired',
  },
  {
    name: '7 Days After Expiry (Final Notice)',
    daysBefore: -7,
    channels: ['email', 'whatsapp'],
    isActive: true,
    event: 'expired',
  },
];

export interface DefaultTemplateDef {
  name: string;
  channel: 'email' | 'whatsapp';
  subject?: string;
  body: string;
  variables: string[];
  whatsappTemplateName?: string;
  language?: string;
  variableMapping?: string[];
  approvalStatus?: string;
}

export const COMMUNICATION_VARIABLES = [
  'company_name',
  'admin_name',
  'plan',
  'expiry_date',
  'days_left',
  'renew_link',
  'amount',
];

const emailWrapper = (
  title: string,
  bodyContent: string,
  actionText?: string,
  actionLink?: string,
) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8F9F7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #14201C; line-height: 1.5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #F8F9F7; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 580px; background-color: #ffffff; border-radius: 16px; border: 1px solid #E7EAE6; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
          <!-- Header -->
          <tr>
            <td style="background-color: #0F2D2A; padding: 28px 32px; text-align: left;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <span style="display: inline-block; width: 10px; height: 10px; background-color: #C9A24B; border-radius: 50%; margin-right: 8px;"></span>
                    <span style="color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: -0.02em;">Keystone <span style="color: #52B183; font-weight: 400;">HRM</span></span>
                  </td>
                  <td align="right">
                    <span style="color: #A3B8B0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 600;">Platform Notice</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Body Content -->
          <tr>
            <td style="padding: 36px 32px;">
              <h1 style="margin: 0 0 16px 0; font-size: 22px; font-weight: 600; color: #14201C;">${title}</h1>
              ${bodyContent}
              ${
                actionText && actionLink
                  ? `
              <div style="margin: 32px 0 16px 0; text-align: left;">
                <a href="${actionLink}" style="display: inline-block; background-color: #52B183; color: #ffffff; text-decoration: none; padding: 13px 26px; border-radius: 8px; font-weight: 600; font-size: 14px; box-shadow: 0 2px 6px rgba(82, 177, 131, 0.25);">
                  ${actionText}
                </a>
              </div>`
                  : ''
              }
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #F8F9F7; border-top: 1px solid #E7EAE6; padding: 24px 32px; font-size: 12px; color: #6B7770;">
              <p style="margin: 0 0 6px 0;">This is an automated operational notification for <strong>{{company_name}}</strong> from Keystone HRM Platform Management.</p>
              <p style="margin: 0;">Need assistance? Contact our team at <a href="mailto:support@keystonehrm.com" style="color: #3F9468; text-decoration: none; font-weight: 500;">support@keystonehrm.com</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

export const DEFAULT_MESSAGE_TEMPLATES: DefaultTemplateDef[] = [
  // 1. Expiring soon
  {
    name: 'expiring_soon',
    channel: 'email',
    subject:
      'Action Required: Your Keystone HRM {{plan}} plan expires in {{days_left}} days',
    variables: [
      'company_name',
      'admin_name',
      'plan',
      'expiry_date',
      'days_left',
      'renew_link',
    ],
    body: emailWrapper(
      'Your Subscription Is Expiring Soon',
      `<p>Hi {{admin_name}},</p>
<p>We are reaching out to let you know that the <strong>{{plan}}</strong> plan for <strong>{{company_name}}</strong> will expire on <strong>{{expiry_date}}</strong> (<strong>{{days_left}} days left</strong>).</p>
<p>To ensure uninterrupted access to your attendance logs, payroll calculations, and employee self-service portal, please renew your subscription before the expiration date.</p>
<div style="background-color: #F8F9F7; border: 1px solid #E7EAE6; border-radius: 8px; padding: 16px; margin: 20px 0;">
  <table width="100%" style="font-size: 14px;">
    <tr><td style="color: #6B7770; padding: 4px 0;">Company:</td><td style="font-weight: 600; text-align: right;">{{company_name}}</td></tr>
    <tr><td style="color: #6B7770; padding: 4px 0;">Current Tier:</td><td style="font-weight: 600; text-align: right; text-transform: capitalize;">{{plan}}</td></tr>
    <tr><td style="color: #6B7770; padding: 4px 0;">Valid Until:</td><td style="font-weight: 600; text-align: right; color: #C9A24B;">{{expiry_date}}</td></tr>
  </table>
</div>
<p>Click below to review your invoice details and complete your renewal.</p>`,
      'Renew Subscription Now',
      '{{renew_link}}',
    ),
  },
  {
    name: 'expiring_soon',
    channel: 'whatsapp',
    variables: [
      'company_name',
      'admin_name',
      'plan',
      'expiry_date',
      'days_left',
      'renew_link',
    ],
    whatsappTemplateName: 'keystone_expiring_soon',
    language: 'en',
    variableMapping: [
      'admin_name',
      'company_name',
      'plan',
      'days_left',
      'expiry_date',
      'renew_link',
    ],
    approvalStatus: 'APPROVED',
    body: `Hello {{admin_name}}, your {{plan}} subscription for {{company_name}} expires in {{days_left}} days on {{expiry_date}}. Renew now to prevent service disruption: {{renew_link}} - Keystone HRM`,
  },

  // 2. Expiry day
  {
    name: 'expiry_day',
    channel: 'email',
    subject: 'Urgent: Your Keystone HRM {{plan}} subscription expires today',
    variables: [
      'company_name',
      'admin_name',
      'plan',
      'expiry_date',
      'renew_link',
    ],
    body: emailWrapper(
      'Your Subscription Expires Today',
      `<p>Hi {{admin_name}},</p>
<p>This is a reminder that your <strong>{{plan}}</strong> subscription for <strong>{{company_name}}</strong> expires <strong>today, {{expiry_date}}</strong>.</p>
<p>Your workspace is now entering a standard <strong>7-day grace period</strong>. Your team can continue using Keystone HRM normally during this period, but full access will become read-only once the grace period ends.</p>
<p>Please renew your plan today to avoid any interruption.</p>`,
      'Renew Today',
      '{{renew_link}}',
    ),
  },
  {
    name: 'expiry_day',
    channel: 'whatsapp',
    variables: [
      'company_name',
      'admin_name',
      'plan',
      'expiry_date',
      'renew_link',
    ],
    whatsappTemplateName: 'keystone_expiry_day',
    language: 'en',
    variableMapping: ['admin_name', 'company_name', 'plan', 'renew_link'],
    approvalStatus: 'APPROVED',
    body: `Notice: Hello {{admin_name}}, your {{plan}} plan for {{company_name}} expires today. Your 7-day grace period has started. Please renew now to maintain access: {{renew_link}} - Keystone HRM`,
  },

  // 3. Expired
  {
    name: 'expired',
    channel: 'email',
    subject:
      'Keystone HRM Grace Notice: Subscription expired for {{company_name}}',
    variables: [
      'company_name',
      'admin_name',
      'plan',
      'expiry_date',
      'renew_link',
    ],
    body: emailWrapper(
      'Your Subscription Has Expired',
      `<p>Hi {{admin_name}},</p>
<p>The <strong>{{plan}}</strong> subscription for <strong>{{company_name}}</strong> expired on <strong>{{expiry_date}}</strong>.</p>
<p>If you are still within the grace period, please renew immediately. Once grace expires, workspace mutations (such as employee onboarding, punching attendance, or generating payroll) will be locked until payment is recorded.</p>
<p>All your company data remains completely safe and preserved.</p>`,
      'Reactivate Subscription',
      '{{renew_link}}',
    ),
  },
  {
    name: 'expired',
    channel: 'whatsapp',
    variables: [
      'company_name',
      'admin_name',
      'plan',
      'expiry_date',
      'renew_link',
    ],
    whatsappTemplateName: 'keystone_expired',
    language: 'en',
    variableMapping: ['admin_name', 'company_name', 'plan', 'renew_link'],
    approvalStatus: 'APPROVED',
    body: `Hello {{admin_name}}, the {{plan}} plan for {{company_name}} has expired. To restore unrestricted access and keep your operations running smoothly, please renew here: {{renew_link}} - Keystone HRM`,
  },

  // 4. Renewal success
  {
    name: 'renewal_success',
    channel: 'email',
    subject:
      'Payment Confirmation: Keystone HRM {{plan}} renewed for {{company_name}}',
    variables: ['company_name', 'admin_name', 'plan', 'expiry_date', 'amount'],
    body: emailWrapper(
      'Subscription Successfully Renewed',
      `<p>Hi {{admin_name}},</p>
<p>Thank you for renewing your <strong>{{plan}}</strong> subscription for <strong>{{company_name}}</strong>!</p>
<p>We have successfully processed your payment of <strong>{{amount}}</strong>. Your subscription has been extended until <strong>{{expiry_date}}</strong>.</p>
<p>Your team can continue leveraging all Keystone HRM features without interruption.</p>`,
      'Open Workspace',
      'https://hrm-smoky.vercel.app',
    ),
  },
  {
    name: 'renewal_success',
    channel: 'whatsapp',
    variables: ['company_name', 'admin_name', 'plan', 'expiry_date', 'amount'],
    whatsappTemplateName: 'keystone_renewal_success',
    language: 'en',
    variableMapping: [
      'admin_name',
      'company_name',
      'plan',
      'amount',
      'expiry_date',
    ],
    approvalStatus: 'APPROVED',
    body: `Success! Hello {{admin_name}}, your {{plan}} subscription for {{company_name}} has been renewed successfully for {{amount}}. Next renewal date: {{expiry_date}}. Thank you! - Keystone HRM`,
  },

  // 5. Payment failed
  {
    name: 'payment_failed',
    channel: 'email',
    subject: 'Urgent: Payment failed for {{company_name}} on Keystone HRM',
    variables: ['company_name', 'admin_name', 'plan', 'amount', 'renew_link'],
    body: emailWrapper(
      'Payment Could Not Be Processed',
      `<p>Hi {{admin_name}},</p>
<p>We attempted to process your subscription renewal of <strong>{{amount}}</strong> for <strong>{{company_name}}</strong> (<strong>{{plan}}</strong> plan), but the transaction did not succeed.</p>
<p>Please update your billing details or retry the payment using the link below to keep your workspace active.</p>`,
      'Retry Payment',
      '{{renew_link}}',
    ),
  },
  {
    name: 'payment_failed',
    channel: 'whatsapp',
    variables: ['company_name', 'admin_name', 'plan', 'amount', 'renew_link'],
    whatsappTemplateName: 'keystone_payment_failed',
    language: 'en',
    variableMapping: ['admin_name', 'company_name', 'amount', 'renew_link'],
    approvalStatus: 'APPROVED',
    body: `Alert: Hello {{admin_name}}, automated payment of {{amount}} for {{company_name}} failed. Please update your payment method or complete the payment here: {{renew_link}} - Keystone HRM`,
  },

  // 6. Welcome
  {
    name: 'welcome',
    channel: 'email',
    subject: 'Welcome to Keystone HRM, {{company_name}}!',
    variables: ['company_name', 'admin_name', 'plan', 'expiry_date'],
    body: emailWrapper(
      'Welcome to Keystone HRM',
      `<p>Hi {{admin_name}},</p>
<p>Welcome to Keystone HRM! Your workspace for <strong>{{company_name}}</strong> is ready on the <strong>{{plan}}</strong> tier.</p>
<p>You can now onboard employees, define attendance policies, configure leave balances, and automate payroll with ease.</p>
<p>Your current billing period is active until <strong>{{expiry_date}}</strong>.</p>`,
      'Launch Workspace',
      'https://hrm-smoky.vercel.app',
    ),
  },
  {
    name: 'welcome',
    channel: 'whatsapp',
    variables: ['company_name', 'admin_name', 'plan'],
    whatsappTemplateName: 'keystone_welcome',
    language: 'en',
    variableMapping: ['admin_name', 'company_name', 'plan'],
    approvalStatus: 'APPROVED',
    body: `Welcome to Keystone HRM, {{admin_name}}! The workspace for {{company_name}} is now ready on the {{plan}} plan. Login at https://hrm-smoky.vercel.app to get started!`,
  },

  // 7. Plan changed
  {
    name: 'plan_changed',
    channel: 'email',
    subject: 'Plan Updated: {{company_name}} is now on the {{plan}} tier',
    variables: ['company_name', 'admin_name', 'plan'],
    body: emailWrapper(
      'Your Subscription Plan Has Changed',
      `<p>Hi {{admin_name}},</p>
<p>We have updated the subscription plan for <strong>{{company_name}}</strong> to <strong>{{plan}}</strong>.</p>
<p>Your workspace limits and accessible modules have been automatically adjusted to reflect your new tier.</p>`,
      'View Workspace',
      'https://hrm-smoky.vercel.app',
    ),
  },
  {
    name: 'plan_changed',
    channel: 'whatsapp',
    variables: ['company_name', 'admin_name', 'plan'],
    whatsappTemplateName: 'keystone_plan_changed',
    language: 'en',
    variableMapping: ['admin_name', 'company_name', 'plan'],
    approvalStatus: 'APPROVED',
    body: `Plan update: Hello {{admin_name}}, your Keystone HRM subscription for {{company_name}} has been updated to {{plan}}. New limits and features are now active!`,
  },

  // 8. Account suspended
  {
    name: 'account_suspended',
    channel: 'email',
    subject: 'Important: Workspace suspended for {{company_name}}',
    variables: ['company_name', 'admin_name'],
    body: emailWrapper(
      'Workspace Suspended',
      `<p>Hi {{admin_name}},</p>
<p>Your Keystone HRM workspace for <strong>{{company_name}}</strong> has been temporarily suspended by the platform administrator.</p>
<p>If you believe this is in error or wish to reactivate your account, please reach out to our platform support team immediately at <a href="mailto:support@keystonehrm.com">support@keystonehrm.com</a>.</p>`,
      'Contact Support',
      'mailto:support@keystonehrm.com',
    ),
  },
  {
    name: 'account_suspended',
    channel: 'whatsapp',
    variables: ['company_name', 'admin_name'],
    whatsappTemplateName: 'keystone_account_suspended',
    language: 'en',
    variableMapping: ['admin_name', 'company_name'],
    approvalStatus: 'APPROVED',
    body: `Notice: Hello {{admin_name}}, the Keystone HRM workspace for {{company_name}} has been temporarily suspended. Please contact support@keystonehrm.com for assistance.`,
  },
];
