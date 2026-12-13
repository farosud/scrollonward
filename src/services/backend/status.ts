/** Sync status for a screen: a hook, and the words Profile shows for it. */
import { useSyncExternalStore } from 'react';

import { getServices } from '@/src/services/registry';

import type { BackendStatus } from './sync';

export function useBackendStatus(): BackendStatus {
  const { backend } = getServices();
  return useSyncExternalStore(backend.subscribe, backend.getStatus, backend.getStatus);
}

const SYNC_WORD: Record<BackendStatus['status'], string> = {
  'local-only': 'Local only',
  syncing: 'Syncing',
  synced: 'Synced',
  offline: 'Offline',
  error: 'Sync paused',
};

/** "Local only", "Guest · Synced", "Signed in · Offline"... */
export function accountLabel(status: BackendStatus): string {
  if (status.account === 'none') return status.status === 'offline' ? 'Offline' : 'Local only';
  return `${status.account === 'guest' ? 'Guest' : 'Signed in'} · ${SYNC_WORD[status.status]}`;
}

/** One sentence on where the data is, for the row's hint. */
export function accountHint(status: BackendStatus): string {
  if (status.account === 'none') {
    return status.status === 'offline'
      ? 'No connection. Everything is saved on this device.'
      : 'Everything is saved on this device only.';
  }
  if (status.status === 'offline' || status.status === 'error') {
    return 'Saved on this device. Changes are sent when the connection is back.';
  }
  return status.account === 'guest'
    ? 'Saved on this device and backed up to a guest account.'
    : 'Saved on this device and backed up to your account.';
}
