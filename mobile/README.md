# Zhimera Workshop for mobile

Workshop uses Expo Router and Tamagui for its iOS and Android header, sign-in screens, and navigation drawer. The drawer uses your real organizations, projects, and Workshop color scheme. Swipe in from the left or tap the menu button on a phone. Wide tablets can keep the sidebar visible. The existing Workshop tools open inside that native shell and use the same data as the website.

## Use your PC’s Workshop on your iPhone

1. From `client/mobile`, run `./Start-LocalWorkshop.ps1` in PowerShell 7.4 or later on Windows. It prints the HTTPS address and an iPhone certificate download link. Keep the PC and the phone on the same Wi-Fi. The launcher watches the shared web source and rebuilds the mobile web screens after edits. Reload Workshop in Expo to pick up the latest web build.
2. Open the certificate link in Safari. Install **Workshop Local Development** under **Settings → General → VPN & Device Management**. Enable trust under **Settings → General → About → Certificate Trust Settings**. Remove the profile when you finish local testing. [Apple’s certificate trust instructions](https://support.apple.com/en-us/102390)
3. Run `npx expo start --go --lan` and scan the QR code. The Expo app uses the same LAN address as Metro to find your local Workshop.
4. Choose a sign-in method. GitHub can finish on your phone when Device Flow is enabled. Google can finish on your phone in a configured iPhone development build.

Email sign-in and **Use PC approval** use the same local pairing flow. Enter the displayed code at `http://127.0.0.1:5481/` on the PC, sign in to Workshop, and select **Connect this phone**.

## Sign in on the phone

- **GitHub** works in Expo Go and installed builds. Enable **Device Flow** on the GitHub OAuth app already configured in `Authentication:GitHub:ClientId`. In Workshop, tap **Copy code and open GitHub**, paste the code, approve Workshop, and return to the app. [GitHub Device Flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow)
- **Google on iPhone** uses Google’s system sign-in sheet. In the same Google Cloud project as the API’s existing web OAuth client, create an iOS OAuth client for `site.dev-hub.workshop.mobile`. Set the resulting **public client ID** in both places below before building. [Google Sign-In for iOS](https://developers.google.com/identity/sign-in/ios/start-integrating)

  - In `client/mobile/.env.local`, set `EXPO_PUBLIC_WORKSHOP_GOOGLE_IOS_CLIENT_ID=<iOS OAuth client ID>`. Expo uses this value to register Google’s return URL in the native app.
  - In `api`, set `Authentication:Google:MobileIosClientId` in the API’s local user secrets. The API uses the existing `Authentication:Google:ClientId` as the token audience. Restart the API after setting it.

  Install a signed iOS development build with the new return URL. For EAS Build, set the same `EXPO_PUBLIC_WORKSHOP_GOOGLE_IOS_CLIENT_ID` in the build profile’s EAS environment. The Google flow returns to the app after you select an account. [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/)

Both providers use the existing Workshop accounts and require internet access to the provider during sign-in. The Workshop API and projects stay on your PC. Your iPhone still uses the trusted certificate to connect to the PC over Wi-Fi.

## Run a development build

From `client/mobile`, run `npm ci`, then `npm run android` on a machine with the Android SDK or `npm run ios` on a Mac with Xcode. Start Metro with `npm start` for later sessions. Installed builds return to Workshop automatically after browser sign-in. [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/)

To preview on the same local network in Expo Go, run `npm run dev:mobile-preview -- --host` from `client` and `npx expo start --go --lan` from `client/mobile`. Choose **Explore a sample project** on the sign-in screen.

When connecting to a remote Workshop server, Google and GitHub open in the system browser sheet and use that server’s existing account configuration. In Expo Go, copy the one-time sign-in link after authorizing, close the browser sheet, and choose **Paste sign-in link**.

For a build without a LAN Metro session, set `EXPO_PUBLIC_WORKSHOP_URL` to the trusted HTTPS Workshop address. The server must serve this version of the Workshop client, including `/mobile/complete`, and the existing `/api/auth/desktop/authorize` and `/api/auth/desktop/exchange` endpoints. A remote environment also needs reachable OAuth callbacks.

## Build and verify

`npm run typecheck` checks the app and `npm run export` builds the Android and iOS bundles. The EAS `preview` profile builds an internal Android APK or an iOS build for registered devices after the project and signing credentials are configured. [Expo internal distribution](https://docs.expo.dev/build/internal-distribution/)
