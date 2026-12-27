import {workshopRequest, type WorkshopExchange, type WorkshopSignInAttempt} from './sign-in';

const githubVerificationUri = 'https://github.com/login/device';

export type GitHubAttempt = {
  key: string;
  userCode: string;
  verificationUri: string;
  expiresAt: number;
  retryAfter: number;
  verifier: string;
};

type GoogleResult = {status: 'approved'; exchange: WorkshopExchange} |
  {status: 'unavailable' | 'cancelled' | 'link-account' | 'failed' | 'unverified'};

export function isWorkshopCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z0-9_-]{43}$/.test(code);
}

function mobileRequest(origin: string, path: string, body?: object) {
  return workshopRequest(`${origin}/api/auth/mobile/${path}`, body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  } : {method: 'GET'});
}

export async function signInWithGoogle(origin: string, iosClientId: string, attempt: WorkshopSignInAttempt): Promise<GoogleResult> {
  const configuration = await mobileRequest(origin, 'google');
  if (!configuration.ok) return {status: 'unavailable'};
  const {iosClientId: expectedClientId, webClientId} = await configuration.json();
  if (expectedClientId !== iosClientId || typeof webClientId !== 'string' || !webClientId.endsWith('.apps.googleusercontent.com')) {
    return {status: 'unavailable'};
  }

  let idToken: string | null;
  try {
    const {GoogleSignin, isSuccessResponse} = await import('@react-native-google-signin/google-signin');
    GoogleSignin.configure({iosClientId, webClientId});
    const result = await GoogleSignin.signIn();
    if (!isSuccessResponse(result)) return {status: 'cancelled'};
    idToken = result.data.idToken;
  } catch {
    return {status: 'failed'};
  }

  if (!idToken) return {status: 'failed'};
  const response = await mobileRequest(origin, 'google', {idToken, challenge: attempt.challenge});
  if (response.status === 409) return {status: 'link-account'};
  if (response.status === 401) return {status: 'unverified'};
  if (!response.ok) return {status: 'failed'};
  const {code} = await response.json();
  return isWorkshopCode(code) ? {status: 'approved', exchange: {code, verifier: attempt.verifier}} : {status: 'failed'};
}

export async function startGitHubSignIn(origin: string, attempt: WorkshopSignInAttempt) {
  const response = await mobileRequest(origin, 'github/start', {challenge: attempt.challenge});
  if (!response.ok) return null;

  const {key, userCode, verificationUri, expiresIn, retryAfter} = await response.json();
  if (typeof key !== 'string' || !/^[A-F0-9]{64}$/.test(key) ||
      typeof userCode !== 'string' || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(userCode) ||
      verificationUri !== githubVerificationUri || !Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 900 ||
      !Number.isInteger(retryAfter) || retryAfter < 1 || retryAfter > 60) return null;

  return {key, userCode, verificationUri, expiresAt: Date.now() + expiresIn * 1000, retryAfter, verifier: attempt.verifier} as GitHubAttempt;
}

export async function pollGitHubSignIn(origin: string, key: string) {
  const response = await mobileRequest(origin, 'github/poll', {key});
  if (!response.ok) return {status: 'pending'};
  const {status, code, retryAfter} = await response.json();
  return {
    status,
    code: isWorkshopCode(code) ? code : null,
    retryAfter: Number.isInteger(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 900) : undefined,
  };
}
