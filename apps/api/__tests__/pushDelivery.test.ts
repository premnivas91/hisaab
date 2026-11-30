import { eligibleDevices, isInvalidPushToken, planPushDelivery, pushAllowed } from '../src/services/pushDelivery';

describe('FCM delivery planning', () => {
  const devices = [
    { installationId: 'a', token: 'token-a', enabled: true, loggedOut: false },
    { installationId: 'b', token: 'token-b', enabled: true, loggedOut: true },
    { installationId: 'c', token: 'token-c', enabled: false, loggedOut: false },
  ];

  it('sends only to enabled signed-in devices', async () => {
    const sent: string[] = [];
    const attempts = await planPushDelivery({
      category: 'payment',
      title: 'Payment recorded',
      body: 'Ramesh Store recorded a full payment of ₹50.00.',
      notificationId: 'n1',
      devices,
      preference: null,
      sender: {
        async send(input) {
          sent.push(input.token);
          expect(input.body).not.toMatch(/pin|otp|bearer/i);
        },
      },
    });
    expect(sent).toEqual(['token-a']);
    expect(attempts).toEqual([{ installationId: 'a', status: 'sent' }]);
  });

  it('skips every device when push or the category is disabled', async () => {
    expect(pushAllowed('payment', { pushEnabled: false })).toBe(false);
    expect(pushAllowed('security', { pushEnabled: true, categories: { security: false } })).toBe(false);
    const attempts = await planPushDelivery({
      category: 'security',
      title: 'New device',
      body: 'A ANDROID device was registered.',
      notificationId: 'n2',
      devices,
      preference: { pushEnabled: true, categories: { security: false } },
      sender: { async send() { throw new Error('should not send'); } },
    });
    expect(attempts.every((attempt) => attempt.status === 'skipped')).toBe(true);
  });

  it('marks an unregistered token invalid and keeps other errors separate', async () => {
    const attempts = await planPushDelivery({
      category: 'system',
      title: 'Notice',
      body: 'Hello',
      notificationId: 'n3',
      devices: [{ installationId: 'a', token: 'stale', enabled: true, loggedOut: false }],
      preference: { pushEnabled: true },
      sender: {
        async send() {
          const error = new Error('gone') as Error & { code: string };
          error.code = 'messaging/registration-token-not-registered';
          throw error;
        },
      },
    });
    expect(attempts[0].status).toBe('invalid');
    expect(isInvalidPushToken({ code: 'messaging/invalid-registration-token' })).toBe(true);
    expect(eligibleDevices([])).toEqual([]);
  });
});
