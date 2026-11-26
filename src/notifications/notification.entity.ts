import type { Notification, NotificationRecipient } from '@prisma/client';

export type PublicNotification = {
  id: string;
  title: string;
  body: string;
  kind: string;
  link: string | null;
  read: boolean;
  type: string;
  priority: string;
  icon?: string | null;
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  holidayFrom?: string | null;
  holidayTo?: string | null;
  reopenDate?: string | null;
  requiresAck?: boolean;
  acknowledgedAt?: string | null;
  pinned?: boolean;
  createdAt: string;
};

export type AdminBroadcastNotification = {
  id: string;
  title: string;
  body: string;
  type: string;
  priority: string;
  icon?: string | null;
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  holidayFrom?: string | null;
  holidayTo?: string | null;
  reopenDate?: string | null;
  requiresAck: boolean;
  pinned: boolean;
  audienceFilter: any;
  status: string;
  scheduledAt?: string | null;
  sentAt?: string | null;
  createdBy?: string | null;
  source: string;
  createdAt: string;
  totalRecipients: number;
  deliveredCount: number;
  readCount: number;
  acknowledgedCount: number;
};

export function toPublicNotification(
  n: Notification,
  recipient?: NotificationRecipient | null,
): PublicNotification {
  return {
    id: n.id,
    title: n.title,
    body: n.body,
    kind: n.kind ?? n.type ?? 'ANNOUNCEMENT',
    link: n.link ?? null,
    read: recipient ? Boolean(recipient.readAt) : Boolean(n.read),
    type: n.type ?? 'ANNOUNCEMENT',
    priority: n.priority ?? 'NORMAL',
    icon: n.icon ?? null,
    imageUrl: n.imageUrl ?? null,
    attachmentUrl: n.attachmentUrl ?? null,
    holidayFrom: n.holidayFrom ?? null,
    holidayTo: n.holidayTo ?? null,
    reopenDate: n.reopenDate ?? null,
    requiresAck: Boolean(n.requiresAck),
    acknowledgedAt: recipient?.acknowledgedAt
      ? recipient.acknowledgedAt.toISOString()
      : null,
    pinned: Boolean(n.pinned),
    createdAt: n.createdAt.toISOString(),
  };
}
