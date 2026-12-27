import {useLocalSearchParams, useNavigation, useRouter} from 'expo-router';
import type {DrawerNavigationProp} from 'expo-router/drawer';
import WorkshopScreen from '../../App';
import {workshopPathFromSegments, workshopPathSegments} from '../../protocol';

export default function WorkshopRoute() {
  const {segments} = useLocalSearchParams<{segments?: string | string[]}>();
  const router = useRouter();
  const navigation = useNavigation<DrawerNavigationProp<Record<string, object | undefined>>>();

  return <WorkshopScreen path={workshopPathFromSegments(segments)} openDrawer={() => navigation.openDrawer()}
    closeDrawer={() => navigation.closeDrawer()} onWorkshopRoute={path => router.setParams({segments: workshopPathSegments(path)})}/>;
}
