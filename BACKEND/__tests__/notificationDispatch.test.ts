import { planCreditNotifications, planPaymentNotifications } from '../src/services/businessNotifications';
import { eligibleDevices, planPushDelivery } from '../src/services/pushDelivery';

describe('production notification dispatch', () => {
  test('a duplicate payment does not plan another notification', () => {
    const plans = planPaymentNotifications({
      committed: true,
      duplicate: true,
      paymentId: 'pay-1',
      amountMinor: 1500,
      outstandingAfterMinor: 0,
      shopName: 'Shop',
      actorId: 'owner',
      customerUserId: 'customer',
      customerStatus: 'ACTIVE',
      ownerUserId: 'owner',
      ownerStatus: 'ACTIVE',
    });
    expect(plans).toEqual([]);
  });

  test('shop-owner payment notifies the customer only', () => {
    const plans = planPaymentNotifications({
      committed: true,
      duplicate: false,
      paymentId: 'pay-1',
      amountMinor: 1500,
      outstandingAfterMinor: 500,
      shopName: 'Shop',
      actorId: 'owner',
      customerUserId: 'customer',
      customerStatus: 'ACTIVE',
      ownerUserId: 'owner',
      ownerStatus: 'ACTIVE',
    });
    expect(plans.map((plan) => plan.userId)).toEqual(['customer']);
    expect(plans[0].dedupeKey).toBe('payment:pay-1:customer');
  });

  test('credit added by the owner notifies the customer', () => {
    const plans = planCreditNotifications({
      committed: true,
      duplicate: false,
      creditId: 'cr-1',
      amountMinor: 2000,
      shopName: 'Shop',
      actorId: 'owner',
      customerUserId: 'customer',
      customerStatus: 'ACTIVE',
      ownerUserId: 'owner',
      ownerStatus: 'ACTIVE',
    });
    expect(plans).toHaveLength(1);
    expect(plans[0].userId).toBe('customer');
  });

  test('disabled preferences skip every device', async () => {
    const attempts = await planPushDelivery({
      category: 'payment',
      title: 'Payment',
      body: 'Body',
      notificationId: 'n1',
      preference: { pushEnabled: false },
      devices: [{ installationId: 'a', token: 'token-a', enabled: true, loggedOut: false }],
      sender: { send: async () => undefined },
    });
    expect(attempts[0].status).toBe('skipped');
  });

  test('an invalid token is marked invalid and a good token is sent', async () => {
    const attempts = await planPushDelivery({
      category: 'payment',
      title: 'Payment',
      body: 'Body',
      notificationId: 'n1',
      devices: eligibleDevices([
        { installationId: 'bad', token: 'bad', enabled: true, loggedOut: false },
        { installationId: 'good', token: 'good', enabled: true, loggedOut: false },
        { installationId: 'out', token: 'gone', enabled: false, loggedOut: true },
      ]),
      sender: {
        async send(input) {
          if (input.token === 'bad') {
            const error = new Error('gone') as Error & { code: string };
            error.code = 'messaging/registration-token-not-registered';
            throw error;
          }
        },
      },
    });
    expect(attempts).toEqual([
      { installationId: 'bad', status: 'invalid', error: 'messaging/registration-token-not-registered' },
      { installationId: 'good', status: 'sent' },
    ]);
  });
});
