export const mobileCallbackUri = 'site.dev-hub.workshop.mobile://auth/callback';
export const mobileCompletePath = '/mobile/complete';
export const mobilePreviewPath = '/workshop/mobile-preview';
export const mobilePreviewPort = 5174;
export const mobileLocalPort = 5443;
export const mobileCertificatePort = 5480;
export const mobilePairingPort = 5481;
export const mobilePairingPath = '/__workshop_phone';
export const mobileShellAgent = 'ZhimeraWorkshopNative/1';

export const mobileShellEvents = {
  route: 'workshop:native-route',
  workspace: 'workshop:native-workspace',
  theme: 'workshop:native-theme',
  command: 'workshop:native-command',
} as const;

export type MobileChoice = {id: string; name: string};
export type MobileNavGroup = {title: string; items: {path: string; label: string}[]};
export type MobileWorkspace = {
  organization: MobileChoice;
  project: MobileChoice | null;
  projects: MobileChoice[];
  title: string;
  groups: MobileNavGroup[];
  chatUnreadCount?: number;
};
export type MobileTheme = {
  dark: boolean;
  background: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  border: string;
};
export type MobileShellCommand =
  | {type: 'navigate'; path: string}
  | {type: 'project'; id: string}
  | {type: 'members' | 'notifications' | 'chat' | 'sign-out'};

export function workshopPathFromSegments(segments: string | string[] | undefined) {
  const parts = typeof segments === 'string' ? [segments] : segments;
  if (!parts?.length || parts.join('/') === 'home') return '/workshop';
  return parts.every(part => /^[a-z0-9_-]{1,128}$/i.test(part)) ? `/workshop/${parts.join('/')}` : '/workshop';
}

export function workshopPathSegments(pathname: string) {
  const parts = pathname.slice('/workshop'.length).split('/').filter(Boolean);
  return parts.length ? parts : ['home'];
}

export type MobileAuthorizationClient = 'mobile' | 'mobile-copy' | 'mobile-local';
export type MobileOAuthProvider = 'google' | 'github';

export function isMobileOAuthProvider(value: unknown): value is MobileOAuthProvider {
  return value === 'google' || value === 'github';
}

export const mobileSignInEvents = {
  required: 'workshop:sign-in-required',
  ready: 'workshop:sign-in-ready',
  exchange: 'workshop:exchange-sign-in',
  authenticated: 'workshop:authenticated',
  failed: 'workshop:sign-in-failed',
} as const;
