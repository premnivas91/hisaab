import { NotifyUserInput, UserNotificationService } from './userNotification.service';

export async function deliverBusinessNotifications(plans: NotifyUserInput[]): Promise<void> {
  if (plans.length === 0) return;
  const service = new UserNotificationService();
  for (const plan of plans) {
    await service.notifyUser(plan);
  }
}

type AccountStatus = string | null | undefined;

function activeUser(userId: string | null | undefined, status: AccountStatus): string | null {
  if (!userId || status !== 'ACTIVE') return null;
  return userId;
}

function rupees(amountMinor: number): string {
  return `₹${(amountMinor / 100).toFixed(2)}`;
}

export function planPaymentNotifications(event: {
  committed: boolean;
  duplicate: boolean;
  paymentId: string;
  amountMinor: number;
  outstandingAfterMinor: number;
  shopName: string;
  actorId: string;
  customerUserId?: string | null;
  customerStatus?: AccountStatus;
  ownerUserId?: string | null;
  ownerStatus?: AccountStatus;
}): NotifyUserInput[] {
  if (!event.committed || event.duplicate) return [];
  const settlement = event.outstandingAfterMinor <= 0 ? 'full' : 'partial';
  const amount = rupees(event.amountMinor);
  const plans: NotifyUserInput[] = [];
  const customerId = activeUser(event.customerUserId, event.customerStatus);
  const ownerId = activeUser(event.ownerUserId, event.ownerStatus);

  if (customerId && customerId !== event.actorId) {
    plans.push({
      userId: customerId,
      title: 'Payment recorded',
      message: `${event.shopName} recorded a ${settlement} payment of ${amount}.`,
      category: 'payment',
      dedupeKey: `payment:${event.paymentId}:customer`,
      referenceType: 'payment',
      referenceId: event.paymentId,
    });
  }
  if (ownerId && ownerId !== event.actorId) {
    plans.push({
      userId: ownerId,
      title: 'Payment recorded',
      message: `A ${settlement} payment of ${amount} was recorded for ${event.shopName}.`,
      category: 'payment',
      dedupeKey: `payment:${event.paymentId}:owner`,
      referenceType: 'payment',
      referenceId: event.paymentId,
    });
  }
  return plans;
}

export function planCreditNotifications(event: {
  committed: boolean;
  duplicate: boolean;
  creditId: string;
  amountMinor: number;
  shopName: string;
  description?: string;
  actorId: string;
  customerUserId?: string | null;
  customerStatus?: AccountStatus;
  ownerUserId?: string | null;
  ownerStatus?: AccountStatus;
}): NotifyUserInput[] {
  if (!event.committed || event.duplicate) return [];
  const amount = rupees(event.amountMinor);
  const detail = event.description?.trim() ? `${event.description.trim()} · ${amount}` : amount;
  const customerId = activeUser(event.customerUserId, event.customerStatus);
  const ownerId = activeUser(event.ownerUserId, event.ownerStatus);
  const plans: NotifyUserInput[] = [];

  if (event.actorId === customerId && ownerId && ownerId !== customerId) {
    plans.push({
      userId: ownerId,
      title: 'Purchase added',
      message: `${event.shopName}: ${detail}`,
      category: 'purchase',
      dedupeKey: `credit:${event.creditId}:owner`,
      referenceType: 'purchase',
      referenceId: event.creditId,
    });
    return plans;
  }

  if (customerId && customerId !== event.actorId) {
    plans.push({
      userId: customerId,
      title: 'Pending amount added',
      message: `${event.shopName} added a pending amount of ${amount}.`,
      category: 'payment',
      dedupeKey: `credit:${event.creditId}:customer`,
      referenceType: 'credit',
      referenceId: event.creditId,
    });
  }
  return plans;
}

export function planInvitationNotification(event: {
  created: boolean;
  duplicate: boolean;
  invitationId: string;
  shopName: string;
  recipientUserId?: string | null;
  recipientStatus?: AccountStatus;
}): NotifyUserInput[] {
  if (!event.created || event.duplicate) return [];
  const userId = activeUser(event.recipientUserId, event.recipientStatus);
  if (!userId) return [];
  return [{
    userId,
    title: 'Shop invitation',
    message: `${event.shopName} invited you to connect on Hisaab.`,
    category: 'invitation',
    dedupeKey: `invitation:${event.invitationId}`,
    referenceType: 'invitation',
    referenceId: event.invitationId,
  }];
}

export function planNewDeviceNotification(event: {
  created: boolean;
  userId?: string | null;
  userStatus?: AccountStatus;
  installationId: string;
  platform: string;
}): NotifyUserInput[] {
  const userId = activeUser(event.userId, event.userStatus);
  if (!event.created || !userId) return [];
  return [{
    userId,
    title: 'New device registered',
    message: `A ${event.platform} device was registered on your Hisaab account.`,
    category: 'security',
    dedupeKey: `device:${event.installationId}`,
    referenceType: 'device',
    referenceId: event.installationId,
  }];
}

export function planSessionRevocationNotification(event: {
  committed: boolean;
  userId?: string | null;
  userStatus?: AccountStatus;
  tokenVersion: number;
}): NotifyUserInput[] {
  const userId = activeUser(event.userId, event.userStatus);
  if (!event.committed || !userId) return [];
  return [{
    userId,
    title: 'Signed out of all devices',
    message: 'All active Hisaab sessions for your account were signed out.',
    category: 'security',
    dedupeKey: `security:logout-all:${userId}:${event.tokenVersion}`,
    referenceType: 'security',
    referenceId: String(event.tokenVersion),
  }];
}
