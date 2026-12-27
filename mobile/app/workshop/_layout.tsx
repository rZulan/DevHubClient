import {Drawer} from 'expo-router/drawer';
import {useWindowDimensions} from 'react-native';
import {useWideWorkshop, useWorkshopShell, WorkshopDrawer, WorkshopShellProvider} from '../../workshop-shell';

export default function WorkshopLayout() {
  return <WorkshopShellProvider><WorkshopNavigator/></WorkshopShellProvider>;
}

function WorkshopNavigator() {
  const {available, theme} = useWorkshopShell();
  const wide = useWideWorkshop();
  const {width} = useWindowDimensions();
  return <Drawer drawerContent={props => <WorkshopDrawer {...props}/>} screenOptions={{
    headerShown: false,
    drawerType: wide && available ? 'permanent' : 'front',
    drawerStyle: {backgroundColor: theme.surface, width: Math.min(320, width - 48)},
    sceneStyle: {backgroundColor: theme.background},
    swipeEnabled: available && !wide,
    swipeEdgeWidth: 28,
    overlayColor: '#00000072',
  }}>
    <Drawer.Screen name="[...segments]"/>
  </Drawer>;
}
