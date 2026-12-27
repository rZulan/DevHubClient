import {fromByteArray} from 'base64-js';
import * as Crypto from 'expo-crypto';
import {URL, URLSearchParams} from 'react-native-url-polyfill';

import {mobileCallbackUri, mobileLocalPort, mobilePreviewPort, type MobileAuthorizationClient, type MobileOAuthProvider} from './protocol';

const authorizationLifetimeMs = 10 * 60 * 1000;
const callback = new URL(mobileCallbackUri);

export type WorkshopExchange = {code: string; verifier: string};
export type WorkshopSignInAttempt = {url: string; state: string; challenge: string; verifier: string; expiresAt: number};

export async function workshopRequest(url: string, options: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  try {
    return await fetch(url, {...options, credentials: 'omit', redirect: 'error', signal: controller.signal});
  } finally {
    clearTimeout(timeout);
  }
}

function base64Url(base64: string) {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function parseUrl(input: string, base?: string) {
  try {
    return new URL(input, base);
  } catch {
    return null;
  }
}

function getLocalHostname(hostUri: string | undefined) {
  if (!hostUri) return null;
  const metro = parseUrl(`http://${hostUri}`);
  if (!metro || metro.username || metro.password || metro.pathname !== '/' || metro.search || metro.hash) return null;

  const [first, second] = metro.hostname.split('.').map(Number);
  const privateAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(metro.hostname) &&
    (first === 10 || first === 127 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31));
  if (!privateAddress && metro.hostname !== 'localhost' && metro.hostname !== '[::1]') return null;
  return metro.hostname;
}

export function getLocalPreviewOrigin(hostUri: string | undefined) {
  const host = getLocalHostname(hostUri);
  return host ? `http://${host}:${mobilePreviewPort}` : null;
}

export function getLocalWorkshopOrigin(hostUri: string | undefined) {
  const host = getLocalHostname(hostUri);
  return host ? `https://${host}:${mobileLocalPort}` : null;
}

export function getWorkshopOrigin(localOrigin: string | null) {
  const configured = process.env.EXPO_PUBLIC_WORKSHOP_URL;
  if (!configured) return localOrigin;
  const url = parseUrl(configured);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('EXPO_PUBLIC_WORKSHOP_URL must be a trusted HTTPS origin.');
  }
  return url.origin;
}

export async function createSignInAttempt(
  origin: string,
  client: MobileAuthorizationClient = 'mobile',
  provider?: MobileOAuthProvider,
): Promise<WorkshopSignInAttempt> {
  const state = base64Url(fromByteArray(await Crypto.getRandomBytesAsync(32)));
  const verifier = base64Url(fromByteArray(await Crypto.getRandomBytesAsync(32)));
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  const challenge = base64Url(digest);
  const params = new URLSearchParams({client, state, challenge});
  if (provider) params.set('provider', provider);
  return {url: `${origin}/desktop/authorize?${params}`, state, challenge, verifier, expiresAt: Date.now() + authorizationLifetimeMs};
}

export function readSignInResult(input: string, attempt: WorkshopSignInAttempt): WorkshopExchange | null {
  const url = parseUrl(input);
  if (!url || url.protocol !== callback.protocol || url.host !== callback.host || url.pathname !== callback.pathname ||
      url.username || url.password || url.search || attempt.expiresAt <= Date.now()) return null;

  const params = new URLSearchParams(url.hash.slice(1));
  const codes = params.getAll('code');
  const states = params.getAll('state');
  if (codes.length !== 1 || states.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(codes[0]) || states[0] !== attempt.state) return null;
  return {code: codes[0], verifier: attempt.verifier};
}
