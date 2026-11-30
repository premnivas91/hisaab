import {
  planCreditNotifications,
  planInvitationNotification,
  planNewDeviceNotification,
  planPaymentNotifications,
  planSessionRevocationNotification,
} from '../src/services/businessNotifications';

const basePayment = {
  committed: true,
  duplicate: false,
  paymentId: 'pay1',
  amountMinor: 5000,
  outstandingAfterMinor: 0,
  shopName: 'Ramesh Store',
  actorId: 'owner',
  customerUserId: 'customer',
  customerStatus: 'ACTIVE',
  ownerUserId: 'owner',
  ownerStatus: 'ACTIVE',
};

describe('business notification plans', () => {
  it('notifies the customer after the owner records a full payment', () => {
    const plans = planPaymentNotifications(basePayment);
    expect(plans).toHaveLength(1);
    expect(plans[0].userId).toBe('customer');
    expect(plans[0].message).toContain('full');
    expect(plans[0].message).toContain('₹50.00');
    expect(plans[0].dedupeKey).toBe('payment:pay1:customer');
  });

  it('notifies the owner when the customer records a partial payment', () => {
    const plans = planPaymentNotifications({
      ...basePayment,
      actorId: 'customer',
      outstandingAfterMinor: 100,
    });
    expect(plans.map((plan) => plan.userId)).toEqual(['owner']);
    expect(plans[0].message).toContain('partial');
  });

  it('skips failed, duplicate, inactive, and missing recipients', () => {
    expect(planPaymentNotifications({ ...basePayment, committed: false })).toEqual([]);
    expect(planPaymentNotifications({ ...basePayment, duplicate: true })).toEqual([]);
    expect(planPaymentNotifications({ ...basePayment, customerStatus: 'SUSPENDED' })).toEqual([]);
    expect(planPaymentNotifications({ ...basePayment, customerUserId: null })).toEqual([]);
  });

  it('notifies the customer for a new pending amount and the owner for a customer purchase', () => {
    const pending = planCreditNotifications({
      committed: true,
      duplicate: false,
      creditId: 'c1',
      amountMinor: 2500,
      shopName: 'Ramesh Store',
      actorId: 'owner',
      customerUserId: 'customer',
      customerStatus: 'ACTIVE',
      ownerUserId: 'owner',
      ownerStatus: 'ACTIVE',
    });
    expect(pending[0].category).toBe('payment');
    expect(pending[0].referenceType).toBe('credit');
    expect(pending[0].userId).toBe('customer');

    const purchase = planCreditNotifications({
      committed: true,
      duplicate: false,
      creditId: 'c1',
      amountMinor: 2500,
      shopName: 'Ramesh Store',
      description: 'Rice',
      actorId: 'customer',
      customerUserId: 'customer',
      customerStatus: 'ACTIVE',
      ownerUserId: 'owner',
      ownerStatus: 'ACTIVE',
    });
    expect(purchase[0].category).toBe('purchase');
    expect(purchase[0].userId).toBe('owner');
    expect(purchase[0].message).toContain('Rice');
    expect(planCreditNotifications({
      committed: true,
      duplicate: true,
      creditId: 'c1',
      amountMinor: 1,
      shopName: 'Shop',
      actorId: 'owner',
    })).toEqual([]);
  });

  it('invites only an active existing account and ignores a repeat', () => {
    expect(planInvitationNotification({
      created: true,
      duplicate: false,
      invitationId: 'inv1',
      shopName: 'Ramesh Store',
      recipientUserId: 'customer',
      recipientStatus: 'ACTIVE',
    })[0].referenceType).toBe('invitation');
    expect(planInvitationNotification({
      created: true,
      duplicate: false,
      invitationId: 'inv1',
      shopName: 'Ramesh Store',
      recipientUserId: null,
    })).toEqual([]);
    expect(planInvitationNotification({
      created: false,
      duplicate: true,
      invitationId: 'inv1',
      shopName: 'Ramesh Store',
      recipientUserId: 'customer',
      recipientStatus: 'ACTIVE',
    })).toEqual([]);
  });

  it('sends one security notice for a new device and for sign-out of all sessions', () => {
    expect(planNewDeviceNotification({
      created: false,
      userId: 'user',
      userStatus: 'ACTIVE',
      installationId: 'install',
      platform: 'ANDROID',
    })).toEqual([]);
    const device = planNewDeviceNotification({
      created: true,
      userId: 'user',
      userStatus: 'ACTIVE',
      installationId: 'install',
      platform: 'ANDROID',
    });
    expect(device[0].message).not.toMatch(/pin|otp|token/i);
    expect(planSessionRevocationNotification({
      committed: false,
      userId: 'user',
      userStatus: 'ACTIVE',
      tokenVersion: 2,
    })).toEqual([]);
    expect(planSessionRevocationNotification({
      committed: true,
      userId: 'user',
      userStatus: 'INACTIVE',
      tokenVersion: 2,
    })).toEqual([]);
    expect(planSessionRevocationNotification({
      committed: true,
      userId: 'user',
      userStatus: 'ACTIVE',
      tokenVersion: 3,
    })[0].dedupeKey).toBe('security:logout-all:user:3');
  });
});
