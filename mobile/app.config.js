module.exports = ({config}) => {
  const iosClientId = process.env.EXPO_PUBLIC_WORKSHOP_GOOGLE_IOS_CLIENT_ID;
  if (!iosClientId) return config;

  const googleClient = /^([\w-]+)\.apps\.googleusercontent\.com$/.exec(iosClientId);
  if (!googleClient) throw new Error('EXPO_PUBLIC_WORKSHOP_GOOGLE_IOS_CLIENT_ID must be an iOS OAuth client ID.');

  return {
    ...config,
    plugins: [
      ...config.plugins,
      ['@react-native-google-signin/google-signin', {iosUrlScheme: `com.googleusercontent.apps.${googleClient[1]}`}],
    ],
    extra: {...config.extra, workshopGoogleIosClientId: iosClientId},
  };
};
