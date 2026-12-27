import Ionicons from '@expo/vector-icons/Ionicons';
import {useDrawerStatus, type DrawerContentComponentProps} from 'expo-router/drawer';
import {createContext, useContext, useRef, useState, type ComponentProps, type ReactNode} from 'react';
import {Alert, Image, Platform, StyleSheet, useColorScheme, useWindowDimensions} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Button, ScrollView, Text, XStack, YStack} from 'tamagui';

import type {MobileChoice, MobileShellCommand, MobileTheme, MobileWorkspace} from './protocol';

type Icon = ComponentProps<typeof Ionicons>['name'];
type Chooser = 'workspaces' | 'projects';
type RouteContext = {path: string; organizations: MobileChoice[]; user: string};

const dark: MobileTheme = {
  dark: true, background: '#15121f', surface: '#211b30', text: '#f3effa', muted: '#b9afc8',
  accent: '#b299ff', onAccent: '#1e1239', border: '#393047',
};
const light: MobileTheme = {
  dark: false, background: '#f7f4fc', surface: '#ffffff', text: '#211933', muted: '#554b68',
  accent: '#6038bf', onAccent: '#ffffff', border: '#e1d9ed',
};

const icons: Record<string, Icon> = {
  dashboard: 'grid-outline', teams: 'people-outline', 'org-chart': 'git-network-outline', projects: 'folder-outline',
  todo: 'checkbox-outline', calendar: 'calendar-outline', 'bug-reports': 'flag-outline', sdlc: 'trail-sign-outline',
  erd: 'server-outline', uml: 'shapes-outline', 'project-wiki': 'book-outline', notes: 'document-text-outline',
  connections: 'git-merge-outline', settings: 'settings-outline',
};

const emptyRoute: RouteContext = {path: '/workshop', organizations: [], user: ''};

function useShellState() {
  const systemTheme = useColorScheme() === 'light' ? light : dark;
  const [theme, setTheme] = useState<MobileTheme | null>(null);
  const [route, setRoute] = useState(emptyRoute);
  const [workspace, setWorkspace] = useState<MobileWorkspace | null>(null);
  const [chooser, setChooser] = useState<Chooser | null>(null);
  const [available, setAvailable] = useState(false);
  const send = useRef<((command: MobileShellCommand) => void) | null>(null);
  const organizationId = route.path.split('/')[2];
  return {
    theme: theme ?? systemTheme, setTheme, route, setRoute,
    workspace: workspace?.organization.id === organizationId ? workspace : null, setWorkspace,
    chooser, setChooser, available, setAvailable, send,
  };
}

const Shell = createContext<ReturnType<typeof useShellState> | null>(null);

export function WorkshopShellProvider({children}: {children: ReactNode}) {
  return <Shell.Provider value={useShellState()}>{children}</Shell.Provider>;
}

export function useWorkshopShell() {
  const shell = useContext(Shell);
  if (!shell) throw new Error('Workshop shell is missing its provider.');
  return shell;
}

export function useWideWorkshop() {
  return useWindowDimensions().width >= 900;
}

export function WorkshopHeader({open, canGoBack, goBack}: {open: () => void; canGoBack: boolean; goBack: () => void}) {
  const {theme, workspace, setChooser, send} = useWorkshopShell();
  const wide = useWideWorkshop();

  return <XStack backgroundColor={theme.background} borderBottomColor={theme.border} borderBottomWidth={StyleSheet.hairlineWidth}
    alignItems="center" flexShrink={0} minHeight={Platform.OS === 'ios' ? 56 : 60} paddingHorizontal={8} paddingVertical={6} gap={3}>
    {!wide && <IconButton label="Open navigation" icon="menu-outline" color={theme.text} onPress={() => {setChooser(null); open();}}/>}
    {canGoBack && <IconButton label="Go back" icon={Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back'} color={theme.text} onPress={goBack}/>}
    <YStack flex={1} minWidth={0} justifyContent="center" gap={1} paddingLeft={wide ? 12 : 3}>
      <Text accessibilityRole="header" numberOfLines={1} color={theme.text} fontWeight="700" fontSize={18} lineHeight="23px">
        {workspace?.title ?? 'Workshop'}
      </Text>
      {workspace && <Text color={theme.muted} numberOfLines={1} fontSize={12} lineHeight="16px">
        {workspace.project?.name ?? workspace.organization.name}
      </Text>}
    </YStack>
    {workspace && <IconButton label="Notifications" icon="notifications-outline" color={theme.text} onPress={() => send.current?.({type: 'notifications'})}/>}
    {workspace?.chatUnreadCount !== undefined && <IconButton label="Chat" icon="chatbubble-outline" color={theme.text}
      unreadCount={workspace.chatUnreadCount} onPress={() => send.current?.({type: 'chat'})}/>}
  </XStack>;
}

export function WorkshopDrawer({navigation}: DrawerContentComponentProps) {
  const {theme, route, workspace, chooser, setChooser, send} = useWorkshopShell();
  const wide = useWideWorkshop();
  const drawerOpen = useDrawerStatus() === 'open';
  const activePage = route.path.split('/')[3];
  const organizationPath = workspace ? `/workshop/${encodeURIComponent(workspace.organization.id)}` : '';

  function act(command: MobileShellCommand) {
    if (!wide) navigation.closeDrawer();
    setChooser(null);
    send.current?.(command);
  }

  function signOut() {
    Alert.alert('Sign out of Workshop?', undefined, [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Sign out', style: 'destructive', onPress: () => act({type: 'sign-out'})},
    ]);
  }

  return <SafeAreaView style={[styles.drawer, {backgroundColor: theme.surface}]} edges={['top', 'left', 'bottom']}
    accessibilityViewIsModal={!wide && drawerOpen}>
    <XStack alignItems="center" minHeight={57} paddingHorizontal={18} gap={10}>
      <Image source={require('./assets/mark.png')} style={styles.mark}/>
      <Text flex={1} minWidth={0} numberOfLines={1} color={theme.text} fontSize={19} fontWeight="700">Workshop</Text>
      {!wide && <IconButton label="Close navigation" icon="close" color={theme.muted} onPress={() => navigation.closeDrawer()}/>}
    </XStack>
    <ScrollView contentContainerStyle={styles.rows} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <YStack backgroundColor={theme.background} borderRadius={15} padding={5} marginBottom={12}>
        <DrawerRow icon="business-outline" label={workspace?.organization.name ?? 'Workspaces'} theme={theme}
          expanded={chooser === 'workspaces'} onPress={() => setChooser(chooser === 'workspaces' ? null : 'workspaces')}/>
        {chooser === 'workspaces' && <YStack paddingLeft={14} gap={2}>
          {route.organizations.map(organization => <DrawerRow key={organization.id} label={organization.name} icon="business-outline"
            theme={theme} selected={workspace?.organization.id === organization.id}
            onPress={() => act({type: 'navigate', path: `/workshop/${encodeURIComponent(organization.id)}/dashboard`})}/>)}
          <DrawerRow icon="apps-outline" label="Manage workspaces" theme={theme} onPress={() => act({type: 'navigate', path: '/workshop?choose=1'})}/>
        </YStack>}
        {workspace && <DrawerRow icon="folder-outline" label={workspace.project?.name ?? 'Projects'} theme={theme}
          expanded={chooser === 'projects'} onPress={() => setChooser(chooser === 'projects' ? null : 'projects')}/>}
        {workspace && chooser === 'projects' && <YStack paddingLeft={14} gap={2}>
          {workspace.projects.map(project => <DrawerRow key={project.id} label={project.name} icon="folder-open-outline"
            theme={theme} selected={workspace.project?.id === project.id} onPress={() => act({type: 'project', id: project.id})}/>)}
          <DrawerRow icon="folder-open-outline" label="All projects" theme={theme}
            onPress={() => act({type: 'navigate', path: `${organizationPath}/projects`})}/>
        </YStack>}
      </YStack>
      {workspace?.groups.filter(group => group.items.length > 0).map(group => <YStack key={group.title} gap={2} marginBottom={14}>
        <Text color={theme.muted} fontWeight="700" fontSize={12} paddingHorizontal={12} paddingBottom={4}>{group.title}</Text>
        {group.items.map(item => <DrawerRow key={item.path} label={item.label} icon={icons[item.path] ?? 'ellipse-outline'} theme={theme}
          selected={activePage === item.path} onPress={() => act({type: 'navigate', path: `${organizationPath}/${item.path}`})}/>)}
      </YStack>)}
      {workspace && <DrawerRow icon="people-circle-outline" label="Members" theme={theme} onPress={() => act({type: 'members'})}/>}
    </ScrollView>
    <XStack alignItems="center" gap={10} paddingHorizontal={16} paddingVertical={10} minHeight={62} borderTopColor={theme.border}
      borderTopWidth={StyleSheet.hairlineWidth}>
      <YStack backgroundColor={theme.background} width={34} height={34} borderRadius={17} alignItems="center" justifyContent="center">
        <Text color={theme.text} fontSize={13} fontWeight="700">{route.user.trim().slice(0, 1).toUpperCase() || 'W'}</Text>
      </YStack>
      <Text flex={1} minWidth={0} color={theme.text} numberOfLines={1} fontSize={14} fontWeight="600">{route.user || 'Workshop account'}</Text>
      <IconButton icon="log-out-outline" label="Sign out" color={theme.muted} onPress={signOut}/>
    </XStack>
  </SafeAreaView>;
}

function DrawerRow({label, icon, expanded, selected, theme, onPress}: {
  label: string; icon: Icon; expanded?: boolean; selected?: boolean; theme: MobileTheme; onPress: () => void;
}) {
  return <Button size={false} borderWidth={0} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected, expanded}}
    minHeight={46} borderRadius={11} flexDirection="row" alignItems="center" paddingHorizontal={11} gap={11}
    backgroundColor={`${selected ? `${theme.accent}26` : 'transparent'} press:${theme.accent}40`} onPress={onPress}>
    <Ionicons name={icon} size={20} color={selected ? theme.accent : theme.muted}/>
    <Text flex={1} minWidth={0} color={theme.text} numberOfLines={1} fontWeight={selected || expanded !== undefined ? '700' : '500'} fontSize={15}>{label}</Text>
    {expanded !== undefined && <Ionicons color={theme.muted} name={expanded ? 'chevron-up' : 'chevron-down'} size={16}/>}
  </Button>;
}

function IconButton({label, icon, color, onPress, unreadCount = 0}: {
  label: string; icon: Icon; color: string; onPress: () => void; unreadCount?: number;
}) {
  const {theme} = useWorkshopShell();
  return <Button size={false} variant="quiet" borderWidth={0} accessibilityRole="button"
    accessibilityLabel={unreadCount > 0 ? `${label}, ${unreadCount} unread` : label} onPress={onPress} width={44} height={44} borderRadius={22}
    alignItems="center" justifyContent="center" backgroundColor={`transparent press:${color}20`}>
    <Ionicons name={icon} size={23} color={color}/>
    {unreadCount > 0 && <YStack position="absolute" top={1} right={0} minWidth={18} paddingHorizontal={4} height={18}
      alignItems="center" justifyContent="center" borderRadius={9} backgroundColor={theme.accent}
      pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text color={theme.onAccent} fontSize={10} fontWeight="700">{unreadCount > 99 ? '99+' : unreadCount}</Text>
    </YStack>}
  </Button>;
}

const styles = StyleSheet.create({
  drawer: {flex: 1},
  mark: {height: 31, width: 31},
  rows: {paddingHorizontal: 12, paddingTop: 6, paddingBottom: 14},
});
