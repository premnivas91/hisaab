type Hook = () => Promise<void>;

let beforeLogout: Hook | null = null;

const openListeners = new Set<() => void>();
let inboxPending = false;

export function setPushLogoutHook(hook: Hook | null) {
  beforeLogout = hook;
}

export async function runPushLogoutHook() {
  if (!beforeLogout) return;
  try {
    await beforeLogout();
  } catch {
    // Logout continues if the device token could not be removed.
  }
}

export function requestOpenNotificationInbox() {
  inboxPending = true;
  openListeners.forEach((listener) => listener());
}

export function subscribeNotificationInboxOpen(listener: () => void) {
  openListeners.add(listener);
  if (inboxPending) listener();
  return () => {
    openListeners.delete(listener);
  };
}

export function consumeNotificationInboxOpen() {
  inboxPending = false;
}
