import {mobileShellEvents, type MobileChoice, type MobileNavGroup, type MobileTheme, type MobileWorkspace} from './protocol';

const color = /^#[a-f0-9]{6}$/i;
const tool = /^[a-z0-9-]{1,64}$/;
const id = /^[a-z0-9_-]{1,128}$/i;

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function choice(value: unknown): MobileChoice | null {
  const item = asObject(value);
  return typeof item?.id === 'string' && id.test(item.id) && typeof item.name === 'string'
    ? {id: item.id, name: item.name.slice(0, 200)} : null;
}

function choices(value: unknown): MobileChoice[] {
  return Array.isArray(value) ? value.map(choice).filter(item => item !== null) : [];
}

function readWorkspace(value: unknown): MobileWorkspace | null {
  const data = asObject(value);
  const organization = choice(data?.organization);
  if (!organization || typeof data?.title !== 'string' || !Array.isArray(data.groups)) return null;
  const groups: MobileNavGroup[] = [];
  for (const candidate of data.groups) {
    const group = asObject(candidate);
    if (typeof group?.title !== 'string' || !Array.isArray(group.items)) continue;
    const items = group.items.flatMap(value => {
      const item = asObject(value);
      return typeof item?.path === 'string' && tool.test(item.path) && typeof item.label === 'string'
        ? [{path: item.path, label: item.label.slice(0, 120)}] : [];
    });
    groups.push({title: group.title.slice(0, 120), items});
  }
  const count = data.chatUnreadCount;
  const chatUnreadCount = typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : undefined;
  return {organization, project: choice(data.project), projects: choices(data.projects), title: data.title.slice(0, 160), groups, chatUnreadCount};
}

function readTheme(value: unknown): MobileTheme | null {
  const data = asObject(value);
  if (typeof data?.dark !== 'boolean') return null;
  const keys = ['background', 'surface', 'text', 'muted', 'accent', 'onAccent', 'border'] as const;
  if (!keys.every(key => typeof data[key] === 'string' && color.test(data[key]))) return null;
  return data as MobileTheme;
}

export function readShellMessage(message: Record<string, unknown>) {
  switch (message.event) {
    case mobileShellEvents.route:
      return {type: 'route' as const, organizations: choices(message.organizations), user: typeof message.user === 'string' ? message.user.slice(0, 200) : ''};
    case mobileShellEvents.workspace: {
      const workspace = readWorkspace(message.workspace);
      return workspace && {type: 'workspace' as const, workspace};
    }
    case mobileShellEvents.theme: {
      const theme = readTheme(message.theme);
      return theme && {type: 'theme' as const, theme};
    }
    default: return null;
  }
}
