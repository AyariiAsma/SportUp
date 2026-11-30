interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
}

/**
 * Dispatches push notifications via Expo's Push API in batches of 100.
 * Fails silently in dev/offline environments so API requests never fail.
 */
export async function sendExpoPushBatch(messages: ExpoPushMessage[]): Promise<void> {
  const valid = messages.filter(
    (m) => m.to && (m.to.startsWith('ExponentPushToken[') || m.to.startsWith('ExpoPushToken['))
  );
  if (valid.length === 0) return;

  for (let i = 0; i < valid.length; i += 100) {
    const chunk = valid.slice(i, i + 100);
    try {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });
    } catch {
      // Non-fatal in dev or offline environments
    }
  }
}
