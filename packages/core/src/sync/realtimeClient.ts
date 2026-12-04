export interface RealtimePingPayload {
  senderDeviceId: string;
  sentAt: string;
}

export interface RealtimeChannelPort {
  subscribe(onPing: (payload: RealtimePingPayload) => void): () => void;
}

/**
 * Listens for remote device sync pings and ignores self-originated pings.
 */
export function createRealtimeSyncListener(
  channel: RealtimeChannelPort,
  currentDeviceId: string,
  onRemoteSyncRequired: (payload: RealtimePingPayload) => void,
): () => void {
  return channel.subscribe((payload) => {
    if (!payload.senderDeviceId || payload.senderDeviceId === currentDeviceId) {
      return;
    }
    onRemoteSyncRequired(payload);
  });
}
