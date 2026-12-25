import { DeviceType, deviceType } from "expo-device";
import { type ModalProps, Platform } from "react-native";

export const isTabletDevice =
  (Platform.OS === "ios" || Platform.OS === "android") && deviceType === DeviceType.TABLET;

/** En tableta, un modal gira con el equipo. */
export const allOrientations: ModalProps["supportedOrientations"] = [
  "portrait",
  "portrait-upside-down",
  "landscape-left",
  "landscape-right",
];
