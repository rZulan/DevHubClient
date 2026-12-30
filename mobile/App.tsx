import * as Clipboard from 'expo-clipboard';
import Constants, {ExecutionEnvironment} from 'expo-constants';
import {useDrawerStatus} from 'expo-router/drawer';
import {StatusBar} from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator, BackHandler, Image, Linking, Platform, Pressable, StyleSheet, Text as NativeText, View, useColorScheme,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import WebView, {type WebViewMessageEvent, type WebViewNavigation} from 'react-native-webview';
import {Button, ScrollView, Text} from 'tamagui';

import {mobileCallbackUri, mobileCertificatePort, mobileCompletePath, mobilePairingPath, mobilePairingPort, mobilePreviewPath, mobileShellAgent, mobileShellEvents, mobileSignInEvents, type MobileOAuthProvider, type MobileShellCommand} from './protocol';
import {createSignInAttempt, getLocalPreviewOrigin, getLocalWorkshopOrigin, getWorkshopOrigin, parseUrl, readSignInResult, workshopRequest, type WorkshopExchange, type WorkshopSignInAttempt} from './sign-in';
import {pollGitHubSignIn, signInWithGoogle, startGitHubSignIn, type GitHubAttempt} from './direct-sign-in';
import {readShellMessage} from './shell-bridge';
import {useWorkshopShell, WorkshopHeader} from './workshop-shell';

const workshopPath = '/workshop';
const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const googleIosClientId = Platform.OS === 'ios' && !expoGo ? Constants.expoConfig?.extra?.workshopGoogleIosClientId : null;
const metroHost = Constants.expoConfig?.hostUri;
const previewOrigin = __DEV__ && expoGo && !process.env.EXPO_PUBLIC_WORKSHOP_URL
  ? getLocalPreviewOrigin(metroHost)
  : null;
const origin = getWorkshopOrigin(__DEV__ ? getLocalWorkshopOrigin(metroHost) : null);
const localOrigin = origin && getLocalWorkshopOrigin(parseUrl(origin)?.host) === origin ? origin : null;
const certificateUrl = localOrigin ? `http://${parseUrl(localOrigin)?.hostname}:${mobileCertificatePort}/workshop-local.mobileconfig` : null;
const browserError = 'Couldn’t finish sign-in. Try opening your browser again.';
const linkAccountError = 'This email belongs to an existing Workshop account. Link the provider in Account settings and try again.';

type Screen = 'loading' | 'workshop' | 'sign-in' | 'finishing' | 'offline';
type PendingExchange = WorkshopExchange & {returnTo: string};
type WorkshopPage = {path: string; origin: string; load: number};
type PhonePairing = {userCode: string; deviceToken: string; expiresAt: number; attempt: WorkshopSignInAttempt};

function pairingRequest(path: 'start' | 'poll', body: object) {
  return workshopRequest(`${localOrigin}${mobilePairingPath}/${path}`, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  });
}

function isWorkshopPath(pathname: string) {
  return pathname === workshopPath || pathname.startsWith(`${workshopPath}/`);
}

function isSignInPath(pathname: string) {
  return pathname === '/login' || pathname === '/register';
}

export default function WorkshopScreen({path, onWorkshopRoute, openDrawer, closeDrawer}: {
  path: string; onWorkshopRoute: (path: string) => void; openDrawer: () => void; closeDrawer: () => void;
}) {
  const {theme, setTheme, setRoute, setWorkspace, send, setAvailable} = useWorkshopShell();
  const drawerOpen = useDrawerStatus() === 'open';
  const webview = useRef<WebView<unknown>>(null);
  const pending = useRef<PendingExchange | null>(null);
  const pasteAttempt = useRef<WorkshopSignInAttempt | null>(null);
  const resumePath = useRef(path);
  const webPath = useRef<string | null>(null);
  const requestedPath = useRef(path);
  const signInBusy = useRef(false);
  const githubBrowserOpen = useRef(false);
  const [source, setSource] = useState<WorkshopPage | null>(origin ? {path, origin, load: 0} : null);
  const [screen, setScreen] = useState<Screen>(origin ? 'loading' : 'sign-in');
  const [shellReady, setShellReady] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [canPaste, setCanPaste] = useState(false);
  const [pairing, setPairing] = useState<PhonePairing | null>(null);
  const [pcFallback, setPcFallback] = useState<MobileOAuthProvider | null>(null);
  const [githubAttempt, setGitHubAttempt] = useState<GitHubAttempt | null>(null);
  const light = useColorScheme() === 'light';
  const colors = light ? lightPalette : darkPalette;
  const showingPreview = source?.origin === previewOrigin;
  const useNativeHeader = screen === 'workshop' && shellReady && !showingPreview;
  const background = useNativeHeader ? theme.background : colors.background;

  useEffect(() => {
    setAvailable(useNativeHeader);
    return () => setAvailable(false);
  }, [setAvailable, useNativeHeader]);

  useEffect(() => {
    if (path === requestedPath.current) return;
    requestedPath.current = path;
    if (path === webPath.current) return;
    resumePath.current = path;
    if (useNativeHeader) send.current?.({type: 'navigate', path});
    else if (screen === 'loading' && !showingPreview && origin) {
      setSource(current => ({origin, path, load: (current?.load ?? 0) + 1}));
    }
  }, [path, screen, send, showingPreview, useNativeHeader]);

  useEffect(() => {
    if (!useNativeHeader) return;
    send.current = command => {
      const input = JSON.stringify({origin, event: mobileShellEvents.command, command});
      webview.current?.injectJavaScript(`
        (function ({origin, event, command}) {
          if (location.origin === origin && /^\\/workshop(?:\\/|$)/.test(location.pathname)) {
            window.dispatchEvent(new CustomEvent(event, {detail: command}));
          }
        })(${input}); true;
      `);
    };
    return () => {send.current = null;};
  }, [send, useNativeHeader]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen !== 'workshop' || drawerOpen || !canGoBack) return false;
      webview.current?.goBack();
      return true;
    });
    return () => listener.remove();
  }, [canGoBack, drawerOpen, screen]);

  useEffect(() => {
    if (screen !== 'loading' && screen !== 'finishing') return;
    const timeout = setTimeout(() => {
      if (screen === 'finishing') failSignIn(browserError);
      else showConnectionError();
    }, 30_000);
    return () => clearTimeout(timeout);
  }, [screen]);

  useEffect(() => {
    if (!pairing || !localOrigin) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function checkPhoneApproval(pair: PhonePairing) {
      if (stopped) return;
      if (Math.min(pair.expiresAt, pair.attempt.expiresAt) <= Date.now()) {
        failSignIn('This code expired. Start sign-in again.');
        return;
      }
      try {
        const reply = await pairingRequest('poll', {deviceToken: pair.deviceToken});
        if (stopped) return;
        if (reply.status === 410) {
          failSignIn('This code expired. Start sign-in again.');
          return;
        }
        if (reply.ok) {
          const result = await reply.json();
          if (stopped) return;
          if (result.status === 'approved' && typeof result.url === 'string') {
            const exchange = readSignInResult(result.url, pair.attempt);
            if (exchange) finishSignIn(exchange);
            else failSignIn('Couldn’t verify this phone’s sign-in. Start again.');
            return;
          }
        }
      } catch {
        // The phone can reconnect to Wi-Fi while the approval is still valid.
      }
      if (!stopped) timer = setTimeout(() => void checkPhoneApproval(pair), 5000);
    }
    timer = setTimeout(() => void checkPhoneApproval(pairing), 2000);
    return () => {stopped = true; clearTimeout(timer);};
  }, [pairing]);

  useEffect(() => {
    if (!githubAttempt || !origin) return;
    const address = origin;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function checkGitHub(attempt: GitHubAttempt) {
      if (attempt.expiresAt <= Date.now()) {
        failSignIn('This GitHub code expired. Start sign-in again.');
        return;
      }
      let retryAfter = attempt.retryAfter;
      try {
        const result = await pollGitHubSignIn(address, attempt.key);
        if (stopped) return;
        if (result.status === 'approved' && result.code) {
          if (Platform.OS === 'ios' && githubBrowserOpen.current) {
            void WebBrowser.dismissBrowser().catch(() => {});
          }
          finishSignIn({code: result.code, verifier: attempt.verifier});
          return;
        }
        if (result.status !== 'pending') {
          const message = result.status === 'link-account' ? linkAccountError
            : result.status === 'unverified-email' ? 'Verify an email address on GitHub and try again.'
            : result.status === 'expired' ? 'This GitHub code expired. Start sign-in again.'
            : result.status === 'denied' ? 'GitHub sign-in was declined. Try again when you’re ready.'
            : 'Couldn’t finish GitHub sign-in. Try again.';
          failSignIn(message);
          return;
        }
        retryAfter = result.retryAfter ?? retryAfter;
      } catch {
        // Keep the attempt active while the phone reconnects to Wi-Fi.
      }
      if (!stopped) timer = setTimeout(() => void checkGitHub(attempt), retryAfter * 1000);
    }
    timer = setTimeout(() => void checkGitHub(githubAttempt), githubAttempt.retryAfter * 1000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [githubAttempt]);

  function showSignIn(url: NonNullable<ReturnType<typeof parseUrl>>) {
    const requested = url.searchParams.get('redirectTo');
    const resume = requested ? parseUrl(requested, origin ?? undefined) : null;
    if (resume?.origin === origin && isWorkshopPath(resume.pathname)) {
      resumePath.current = `${resume.pathname}${resume.search}${resume.hash}`;
    }
    pending.current = null;
    if (drawerOpen) closeDrawer();
    webPath.current = null;
    setShellReady(false);
    setTheme(null);
    setRoute({path: workshopPath, organizations: [], user: ''});
    setWorkspace(null);
    setSource(null);
    setScreen('sign-in');
  }

  function failSignIn(message: string) {
    pending.current = null;
    pasteAttempt.current = null;
    setCanPaste(false);
    setPairing(null);
    setGitHubAttempt(null);
    setPcFallback(null);
    setError(message);
    setScreen('sign-in');
  }

  function load(path: string, next: Screen, pageOrigin = origin) {
    if (!pageOrigin) return;
    webPath.current = null;
    setShellReady(false);
    setCanGoBack(false);
    setSource(current => ({path, origin: pageOrigin, load: (current?.load ?? 0) + 1}));
    setScreen(next);
  }

  function openPreview() {
    if (previewOrigin) load(mobilePreviewPath, 'loading', previewOrigin);
  }

  function returnToSignIn() {
    setSource(null);
    failSignIn('');
  }

  function reloadPage() {
    if (showingPreview) openPreview();
    else load(resumePath.current, 'loading');
  }

  function finishSignIn(exchange: WorkshopExchange) {
    pasteAttempt.current = null;
    setCanPaste(false);
    setPairing(null);
    setGitHubAttempt(null);
    setPcFallback(null);
    setError('');
    pending.current = {...exchange, returnTo: resumePath.current};
    load(mobileCompletePath, 'finishing');
  }

  function offerPcApproval(provider: MobileOAuthProvider, message: string) {
    failSignIn(message);
    setPcFallback(provider);
  }

  async function openGitHubBrowser() {
    if (!githubAttempt || githubBrowserOpen.current) return;
    githubBrowserOpen.current = true;
    setError('');
    try {
      await Clipboard.setStringAsync(githubAttempt.userCode).catch(() => false);
      await WebBrowser.openBrowserAsync(githubAttempt.verificationUri, {dismissButtonStyle: 'done'});
    } catch {
      setError('Couldn’t open GitHub. Try the button again.');
    } finally {
      githubBrowserOpen.current = false;
    }
  }

  async function openSignIn(provider?: MobileOAuthProvider, usePcApproval = false) {
    if (signInBusy.current || !origin) return;
    signInBusy.current = true;
    pasteAttempt.current = null;
    setCanPaste(false);
    setPcFallback(null);
    setOpening(true);
    setError('');
    try {
      const attempt = await createSignInAttempt(origin, expoGo ? 'mobile-copy' : 'mobile', provider);
      if (localOrigin) {
        if (provider === 'google' && !usePcApproval) {
          if (typeof googleIosClientId !== 'string') {
            offerPcApproval(provider, 'Direct Google sign-in needs the installed iPhone build with Google configured.');
            return;
          }
          const result = await signInWithGoogle(origin, googleIosClientId, attempt);
          if (result.status === 'approved') finishSignIn(result.exchange);
          else if (result.status === 'unavailable') offerPcApproval(provider, 'Google sign-in for this iPhone build needs to be configured on your PC.');
          else if (result.status === 'link-account') failSignIn(linkAccountError);
          else if (result.status === 'unverified') failSignIn('Couldn’t verify this Google account. Check its email and try again.');
          else if (result.status === 'failed') offerPcApproval(provider, 'Couldn’t finish Google sign-in. Try again.');
          return;
        }
        if (provider === 'github' && !usePcApproval) {
          const device = await startGitHubSignIn(origin, attempt);
          if (device) setGitHubAttempt(device);
          else offerPcApproval(provider, 'GitHub sign-in on this phone is unavailable. Check that Device Flow is enabled for Workshop.');
          return;
        }
        const response = await pairingRequest('start', {state: attempt.state, challenge: attempt.challenge, provider});
        if (!response.ok) {
          failSignIn('The local Workshop couldn’t start phone sign-in. Try again.');
          return;
        }
        const {userCode, deviceToken, expiresAt} = await response.json();
        if (typeof userCode !== 'string' || !/^[A-F0-9]{5}-[A-F0-9]{5}$/.test(userCode) ||
            typeof deviceToken !== 'string' || !/^[\w-]{43}$/.test(deviceToken) || !Number.isFinite(expiresAt)) {
          failSignIn('The local Workshop sent an invalid sign-in request. Try again.');
          return;
        }
        setPairing({userCode, deviceToken, expiresAt, attempt});
        return;
      }
      const available = await workshopRequest(`${origin}/desktop/authorize`, {method: 'HEAD'}).then(response => response.ok, () => false);
      if (!available) {
        failSignIn('Your phone couldn’t reach the Workshop sign-in server. Try again when it’s online.');
        return;
      }
      if (expoGo) {
        await WebBrowser.openBrowserAsync(attempt.url, {dismissButtonStyle: 'done'});
        pasteAttempt.current = attempt;
        setCanPaste(true);
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(attempt.url, mobileCallbackUri);
      if (result.type !== 'success') return;
      const exchange = readSignInResult(result.url, attempt);
      if (!exchange) {
        failSignIn(browserError);
        return;
      }
      finishSignIn(exchange);
    } catch {
      failSignIn(localOrigin ? 'Connect to your PC’s Wi-Fi and install its Workshop certificate, then try again.'
        : 'Couldn’t open browser sign-in. Check your connection and try again.');
    } finally {
      signInBusy.current = false;
      setOpening(false);
    }
  }

  async function pasteSignInLink() {
    const attempt = pasteAttempt.current;
    if (signInBusy.current || !attempt) return;
    if (attempt.expiresAt <= Date.now()) {
      failSignIn('This sign-in request expired. Start again in your browser.');
      return;
    }

    signInBusy.current = true;
    setPasting(true);
    setError('');
    try {
      const link = (await Clipboard.getStringAsync()).trim();
      const exchange = link.length <= 512 ? readSignInResult(link, attempt) : null;
      if (exchange) finishSignIn(exchange);
      else setError('Copy the sign-in link from this browser session, then try pasting again.');
    } catch {
      setError('Couldn’t read the sign-in link. Copy it in your browser and try again.');
    } finally {
      signInBusy.current = false;
      setPasting(false);
    }
  }

  function updateNavigation({url: address, canGoBack: hasHistory}: WebViewNavigation) {
    const url = parseUrl(address);
    if (source?.origin === origin && url?.origin === origin) {
      setCanGoBack(hasHistory && isWorkshopPath(url.pathname));
      if (isSignInPath(url.pathname)) showSignIn(url);
    }
  }

  function openExternal(url: NonNullable<ReturnType<typeof parseUrl>>) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    void Linking.openURL(url.href).catch(() => {});
  }

  function handleMessage({nativeEvent}: WebViewMessageEvent) {
    if (source?.origin !== origin || parseUrl(nativeEvent.url)?.origin !== origin) return;
    let message: Record<string, unknown> | null;
    try {
      message = JSON.parse(nativeEvent.data);
    } catch {
      return;
    }
    const url = typeof message?.location === 'string' ? parseUrl(message.location) : null;
    if (url?.origin !== origin) return;
    const event = message?.event;
    if (event === mobileSignInEvents.required && isSignInPath(url.pathname)) showSignIn(url);
    if (message && isWorkshopPath(url.pathname)) {
      const update = readShellMessage(message);
      if (update?.type === 'route') {
        const pathname = url.pathname.replace(/\/$/, '');
        webPath.current = pathname;
        resumePath.current = `${pathname}${url.search}${url.hash}`;
        setRoute({path: pathname, organizations: update.organizations, user: update.user});
        if (pathname !== path) onWorkshopRoute(pathname);
        setShellReady(true);
        setScreen(current => current === 'loading' || current === 'finishing' ? 'workshop' : current);
      }
      if (update?.type === 'workspace') setWorkspace(update.workspace);
      if (update?.type === 'theme') setTheme(update.theme);
      return;
    }
    if (url.pathname !== mobileCompletePath || source.path !== mobileCompletePath) return;

    if (event === mobileSignInEvents.ready && pending.current && webview.current) {
      const request = JSON.stringify(
        {origin, path: mobileCompletePath, event: mobileSignInEvents.exchange, attempt: pending.current},
      );
      pending.current = null;
      webview.current.injectJavaScript(`
        (function ({origin, path, event, attempt}) {
          if (window.location.origin === origin && window.location.pathname === path) {
            window.dispatchEvent(new CustomEvent(event, {detail: attempt}));
          }
        })(${request}); true;
      `);
    }
    if (event === mobileSignInEvents.authenticated) setScreen('workshop');
    if (event === mobileSignInEvents.failed) failSignIn(browserError);
  }

  function showConnectionError() {
    pending.current = null;
    setScreen('offline');
  }

  const covered = screen !== 'workshop';
  const working = opening || pasting || screen === 'loading' || screen === 'finishing';
  const heading = screen === 'offline' ? 'Workshop is unavailable' : 'Zphiro Workshop';
  const description = screen === 'offline' ? (showingPreview
    ? 'Start the Workshop preview server on your computer and try again.'
    : localOrigin ? 'Keep Workshop running on your PC and connect your phone to the same Wi-Fi.' : 'Check your connection and try again.')
    : screen === 'loading' ? 'Opening your workspace…'
    : screen === 'finishing' || pasting ? 'Signing in…'
    : opening ? 'Connecting to Workshop sign-in…'
    : canPaste ? 'Copy the sign-in link in your browser, then come back here.'
    : githubAttempt ? 'Paste this code in GitHub, then return here after you approve Workshop.'
    : pairing ? `On your PC, open 127.0.0.1:${mobilePairingPort} and enter this code.`
    : !origin ? 'Set the Workshop HTTPS address in your app configuration, or open this app from the PC’s Expo QR code.'
    : 'Sign in with your Zphiro account.';

  return <SafeAreaView style={[styles.surface, {backgroundColor: background}]}>
    <StatusBar style={useNativeHeader ? (theme.dark ? 'light' : 'dark') : (light ? 'dark' : 'light')}/>
    {useNativeHeader && <WorkshopHeader open={openDrawer} canGoBack={canGoBack} goBack={() => webview.current?.goBack()}/>}
    {showingPreview && !covered && <Pressable accessibilityRole="button" onPress={returnToSignIn} style={styles.previewBack}>
      <Text style={[styles.linkText, {color: colors.accent}]}>Back to sign-in</Text>
    </Pressable>}
    <View
      style={styles.surface}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
    >
      {source && <WebView<unknown>
        key={`${source.origin}:${source.load}`}
        ref={webview}
        source={{uri: `${source.origin}${source.path}`}}
        style={{backgroundColor: background}}
        containerStyle={{backgroundColor: background}}
        applicationNameForUserAgent={showingPreview ? undefined : mobileShellAgent}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess={false}
        mixedContentMode="never"
        thirdPartyCookiesEnabled={false}
        onShouldStartLoadWithRequest={(request) => {
          const url = parseUrl(request.url);
          if (!url) return false;
          if (showingPreview) return url.origin === previewOrigin && url.pathname === mobilePreviewPath;
          if (url.origin !== origin) {
            if (request.isTopFrame !== false) openExternal(url);
            return false;
          }
          if (request.isTopFrame !== false && isSignInPath(url.pathname)) {
            showSignIn(url);
            return false;
          }
          return true;
        }}
        onOpenWindow={({nativeEvent}) => {
          if (showingPreview) return;
          const url = parseUrl(nativeEvent.targetUrl);
          if (url?.origin === origin && isWorkshopPath(url.pathname)) load(`${url.pathname}${url.search}${url.hash}`, 'loading');
          else if (url) openExternal(url);
        }}
        onNavigationStateChange={updateNavigation}
        onMessage={handleMessage}
        onLoad={({nativeEvent}) => {
          const url = parseUrl(nativeEvent.url);
          if (url?.origin === source.origin && isWorkshopPath(url.pathname)) {
            setScreen(current => current === 'loading' ? 'workshop' : current);
          }
        }}
        onError={showConnectionError}
        onHttpError={({nativeEvent}) => {
          if (nativeEvent.url === `${source.origin}${source.path}`) showConnectionError();
        }}
        onContentProcessDidTerminate={reloadPage}
        onRenderProcessGone={reloadPage}
      />}
    </View>
    {covered && <ScrollView style={[styles.overlay, {backgroundColor: colors.background}]} contentContainerStyle={styles.overlayContent}>
      <View style={styles.content}>
        {screen === 'offline'
          ? <View style={[styles.mark, {backgroundColor: colors.surface}]}>
            <Image source={require('./assets/mark.png')} style={styles.image}/>
          </View>
          : <View style={styles.wordmark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.wordmarkSymbol}>
              <Image source={light ? require('./assets/wordmark-light.png') : require('./assets/wordmark.png')} style={styles.wordmarkArtwork}/>
            </View>
            <Text style={[styles.wordmarkName, {color: light ? '#282828' : '#fcfcfc'}]}>PHIRO</Text>
          </View>}
        <Text accessibilityRole="header" accessibilityLabel={heading} style={[styles.title, {color: colors.text}]}>
          {screen === 'offline' ? heading : 'Workshop'}
        </Text>
        <Text accessibilityLiveRegion="polite" lineHeight="21px" style={[styles.description, {color: colors.muted}]}>{description}</Text>
        {error !== '' && screen === 'sign-in' && <Text accessibilityRole="alert" lineHeight="21px" style={[styles.description, {color: colors.error}]}>{error}</Text>}
        {working && <ActivityIndicator color={colors.accent} style={styles.activity}/>}
        {!working && <View style={styles.actions}>
          {screen === 'offline' && <>
            <SignInButton colors={colors} label="Try again" onPress={reloadPage} primary/>
            <SignInButton colors={colors} label="Back to sign-in" onPress={returnToSignIn}/>
          </>}
          {screen === 'sign-in' && pairing && <>
            <NativeText selectable style={[styles.pairCode, {color: colors.text}]}>{pairing.userCode}</NativeText>
            <SignInButton colors={colors} label="Cancel" onPress={returnToSignIn}/>
          </>}
          {screen === 'sign-in' && githubAttempt && <>
            <NativeText selectable style={[styles.pairCode, {color: colors.text}]}>{githubAttempt.userCode}</NativeText>
            <SignInButton colors={colors} label="Copy code and open GitHub" onPress={openGitHubBrowser} primary/>
            <SignInButton colors={colors} label="Cancel" onPress={returnToSignIn}/>
          </>}
          {screen === 'sign-in' && !pairing && !githubAttempt && origin && (canPaste ? <>
            <SignInButton colors={colors} label="Paste sign-in link" onPress={pasteSignInLink} primary/>
            <SignInButton colors={colors} label="Choose a sign-in method" onPress={returnToSignIn}/>
          </> : <>
            <SignInButton colors={colors} label="Continue with Google" onPress={() => openSignIn('google')} primary/>
            <SignInButton colors={colors} label="Continue with GitHub" onPress={() => openSignIn('github')}/>
            <SignInButton colors={colors} label="Sign in with email" onPress={() => openSignIn()}/>
            {pcFallback && <SignInButton colors={colors} label="Use PC approval" onPress={() => openSignIn(pcFallback, true)}/>}
            {previewOrigin && <Pressable accessibilityRole="button" onPress={openPreview} style={styles.previewLink}>
              <Text style={[styles.linkText, {color: colors.muted}]}>Explore a sample project</Text>
            </Pressable>}
          </>)}
          {certificateUrl && !pairing && !githubAttempt && (screen === 'offline' || screen === 'sign-in') && !canPaste && !showingPreview &&
            <SignInButton colors={colors} label="Install local certificate" onPress={() => {
              void Linking.openURL(certificateUrl).catch(() => setError('Open the certificate link from the Workshop console.'));
            }}/>}
        </View>}
      </View>
    </ScrollView>}
  </SafeAreaView>;
}

const darkPalette = {
  background: '#15121f', surface: '#231d35', text: '#f3effa', muted: '#b9afc8',
  error: '#ffb0bb', accent: '#b299ff', onAccent: '#1e1239',
};
const lightPalette = {
  background: '#f7f4fc', surface: '#eee8fa', text: '#211933', muted: '#554b68',
  error: '#a42a42', accent: '#6038bf', onAccent: '#ffffff',
};

function SignInButton({colors, label, onPress, primary = false}: {
  colors: typeof darkPalette; label: string; onPress: () => void; primary?: boolean;
}) {
  return <Button size={false} borderWidth={0} accessibilityRole="button" onPress={onPress}
    style={[styles.button, {backgroundColor: primary ? colors.accent : colors.surface}]} opacity="1 press:0.8">
    <Text style={[styles.buttonText, {color: primary ? colors.onAccent : colors.text}]}>{label}</Text>
  </Button>;
}

const wordmarkSymbolSize = 44;

const styles = StyleSheet.create({
  surface: {flex: 1},
  overlay: {...StyleSheet.absoluteFill},
  overlayContent: {flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  content: {width: '100%', maxWidth: 360, alignItems: 'center', gap: 12},
  mark: {width: 80, height: 80, borderRadius: 25, alignItems: 'center', justifyContent: 'center', marginBottom: 8},
  image: {width: 55, height: 55},
  wordmark: {flexDirection: 'row', alignItems: 'center', gap: 10},
  wordmarkSymbol: {width: wordmarkSymbolSize, height: wordmarkSymbolSize, overflow: 'hidden'},
  wordmarkArtwork: {position: 'absolute', width: wordmarkSymbolSize * 760 / 164, height: wordmarkSymbolSize * 180 / 164,
    left: -wordmarkSymbolSize * 4 / 164, top: -wordmarkSymbolSize * 9 / 164},
  wordmarkName: {fontSize: 39, fontWeight: '900', lineHeight: 44, letterSpacing: 0.95},
  title: {fontSize: 28, fontWeight: '700', textAlign: 'center', letterSpacing: -0.75},
  description: {fontSize: 15, textAlign: 'center'},
  activity: {marginTop: 12},
  actions: {width: '100%', marginTop: 12, gap: 10},
  button: {minHeight: 52, borderRadius: 14, padding: 12, alignItems: 'center', justifyContent: 'center'},
  buttonText: {fontSize: 16, fontWeight: '600', textAlign: 'center'},
  previewLink: {minHeight: 44, justifyContent: 'center', alignItems: 'center'},
  previewBack: {minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 16},
  pairCode: {textAlign: 'center', fontSize: 28, fontWeight: '700', letterSpacing: 2, paddingVertical: 12},
  linkText: {fontSize: 14, fontWeight: '600'},
});
