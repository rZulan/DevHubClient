import {defaultConfig} from '@tamagui/config/v6';
import {createTamagui} from 'tamagui';

export const tamaguiConfig = createTamagui({
  ...defaultConfig,
  settings: {
    ...defaultConfig.settings,
    allowedStyleValues: false,
    onlyAllowShorthands: false,
    styleCompat: 'react-native',
  },
});

type WorkshopTamaguiConfig = typeof tamaguiConfig;

declare module 'tamagui' {
  interface TamaguiCustomConfig extends WorkshopTamaguiConfig {}
}
