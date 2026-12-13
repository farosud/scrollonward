/**
 * The Supabase client, made on first use and only where it can run: never when
 * the backend is not configured, and never during the static web render in Node
 * (no `window`, no storage). Works in Expo Go and on web: JS only.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { readBackendConfig } from './config';
import type { Database } from './database.types';

export type BackendClient = SupabaseClient<Database>;

let client: BackendClient | null = null;
let stopAutoRefresh: (() => void) | null = null;

/** False while the web bundle is being rendered to static HTML in Node. */
export function canRunBackend(): boolean {
  return Platform.OS !== 'web' || typeof window !== 'undefined';
}

/** The client, or null in local-only mode. */
export function getBackendClient(): BackendClient | null {
  if (client) return client;
  if (!canRunBackend()) return null;
  const read = readBackendConfig();
  if (!read.configured) return null;
  const made = createClient<Database>(read.config.url, read.config.anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  client = made;
  if (Platform.OS !== 'web') {
    // Native has no tab visibility to go by: refresh the token only while the app is in front.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void made.auth.startAutoRefresh();
      else void made.auth.stopAutoRefresh();
    });
    stopAutoRefresh = () => sub.remove();
  }
  return client;
}

/** For tests: forget the client and its AppState listener. */
export function resetBackendClient(): void {
  stopAutoRefresh?.();
  stopAutoRefresh = null;
  client = null;
}
