import { DeviceType, deviceType } from "expo-device";
import { Platform } from "react-native";

export const isTabletDevice =
  (Platform.OS === "ios" || Platform.OS === "android") && deviceType === DeviceType.TABLET;
