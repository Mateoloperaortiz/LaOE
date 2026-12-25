import { useIsFocused } from "@react-navigation/native";
import { CameraView, scanFromURLAsync, useCameraPermissions } from "expo-camera";
import { launchImageLibraryAsync } from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { AppState, Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { origin } from "./api";
import { t, tList } from "./copy";
import { attendanceRoute } from "./routes";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText } from "./theme";

type Labels = {
  buttons: string[];
  cameraError: string;
  photoError: string;
  noCode: string;
  invalid: string;
};
export function QRReader({
  labels,
  accept,
  disabled = false,
  formats = ["qr"],
  showPhoto = true,
  inline = false,
  station = false,
  Control = Button,
}: {
  labels: Labels;
  accept: (value: string) => boolean;
  disabled?: boolean;
  formats?: ("qr" | "code128")[];
  showPhoto?: boolean;
  inline?: boolean;
  station?: boolean;
  Control?: typeof Button;
}) {
  const [permission, ask] = useCameraPermissions();
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);
  const lastCameraRead = useRef({ value: "", at: 0 });
  const mounted = useRef(true);
  const focused = useIsFocused();
  const canScan = useRef(focused);
  canScan.current = focused;
  useEffect(() => {
    if (!focused) {
      handled.current = true;
      setVisible(false);
    }
  }, [focused]);
  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") setVisible(false);
    });
    return () => {
      mounted.current = false;
      sub.remove();
    };
  }, []);
  async function start() {
    setError(null);
    try {
      const allowed = permission?.granted || (await ask()).granted;
      if (!mounted.current || !canScan.current) return;
      if (!allowed) {
        setError(labels.cameraError);
        return;
      }
      handled.current = false;
      lastCameraRead.current = { value: "", at: 0 };
      setVisible(true);
    } catch {
      if (mounted.current) setError(labels.cameraError);
    }
  }
  function receive(value: string) {
    if (!mounted.current || !canScan.current || handled.current || disabled) return;
    if (station) {
      const now = Date.now();
      const previous = lastCameraRead.current;
      lastCameraRead.current = { value, at: now };
      if (previous.value === value && now - previous.at < 1500) return;
      setError(accept(value) ? null : labels.invalid);
      return;
    }
    handled.current = true;
    if (!accept(value)) {
      handled.current = false;
      setError(labels.invalid);
      return;
    }
    setVisible(false);
    setError(null);
  }
  async function photo() {
    setError(null);
    handled.current = false;
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
      });
      if (result.canceled || !mounted.current || !canScan.current) return;
      const matches = await scanFromURLAsync(result.assets[0].uri, formats);
      if (matches[0]) receive(matches[0].data);
      else if (mounted.current) setError(labels.noCode);
    } catch {
      if (mounted.current) setError(labels.photoError);
    }
  }
  const camera = visible && focused && !disabled && (
    <CameraView
      style={{ flex: 1 }}
      facing="back"
      barcodeScannerSettings={{ barcodeTypes: formats }}
      onBarcodeScanned={(v) => receive(v.data)}
      onMountError={() => {
        setVisible(false);
        setError(labels.cameraError);
      }}
    />
  );
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{
          flexDirection: inline ? "row" : "column",
          flexWrap: inline ? "wrap" : "nowrap",
          gap: 10,
        }}
      >
        <Control
          disabled={disabled}
          label={labels.buttons[station && visible ? 1 : 0]}
          onPress={station && visible ? () => setVisible(false) : start}
        />
        {showPhoto && (
          <Control disabled={disabled} secondary label={labels.buttons[2]} onPress={photo} />
        )}
      </View>
      <ErrorText text={error} />
      {station ? (
        camera && (
          <View style={{ height: 170, borderRadius: 12, overflow: "hidden" }}>{camera}</View>
        )
      ) : (
        <Modal visible={visible} animationType="slide" onRequestClose={() => setVisible(false)}>
          <View style={{ flex: 1, backgroundColor: "#001f3e" }}>
            {camera}
            <SafeAreaView edges={["bottom", "left", "right"]} style={{ padding: 16, gap: 8 }}>
              <ErrorText text={error} />
              <Button secondary label={labels.buttons[1]} onPress={() => setVisible(false)} />
            </SafeAreaView>
          </View>
        </Modal>
      )}
    </View>
  );
}
export function Scanner({
  open,
  inline = false,
  Control,
}: {
  open: (path: string) => void;
  inline?: boolean;
  Control?: typeof Button;
}) {
  return (
    <QRReader
      inline={inline}
      station={isTabletDevice}
      Control={Control}
      labels={{
        buttons: tList("T-5059"),
        cameraError: t("T-5060"),
        photoError: t("T-5061"),
        noCode: t("T-5062"),
        invalid: t("T-5055"),
      }}
      accept={(value) => {
        const path = attendanceRoute(value, origin);
        if (!path) return false;
        open(path);
        return true;
      }}
    />
  );
}
