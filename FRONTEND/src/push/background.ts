import { Platform } from 'react-native';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';

if (Platform.OS === 'android') {
  try {
    setBackgroundMessageHandler(getMessaging(), async () => {
      // System displays notification payloads. Do not log the message or its token.
    });
  } catch {
    // A messaging setup failure must not stop the app from reaching login.
  }
}
