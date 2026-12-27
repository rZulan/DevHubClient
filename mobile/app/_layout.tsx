import {Slot} from 'expo-router';
import {useColorScheme} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {TamaguiProvider} from 'tamagui';
import {tamaguiConfig} from '../tamagui.config';

export default function RootLayout() {
  const theme = useColorScheme() === 'light' ? 'light' : 'dark';
  return <GestureHandlerRootView style={{flex: 1}}>
    <TamaguiProvider config={tamaguiConfig} defaultTheme={theme}>
      <Slot/>
    </TamaguiProvider>
  </GestureHandlerRootView>;
}
