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
import { Button, brand, ErrorText } from "./theme";

type Labels = {
  buttons: string[];
  cameraError: string;
  photoError: string;
  noCode: string;
  invalid: string;
};
type ReaderOptions = {
  labels: Labels;
  accept: (value: string) => boolean;
  disabled?: boolean;
  formats?: ("qr" | "code128")[];
  station?: boolean;
};

/** La lectura de códigos: una sola por apertura, o seguidas y sin repetir en modo estación. */
function useReader({
  labels,
  accept,
  disabled,
  formats,
  station,
}: ReaderOptions & Required<Pick<ReaderOptions, "formats">>) {
  const [permission, requestPermission] = useCameraPermissions();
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
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") setVisible(false);
    });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
  }, []);
  async function start() {
    setError(null);
    try {
      const allowed = permission?.granted || (await requestPermission()).granted;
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
    if (!accept(value)) {
      setError(labels.invalid);
      return;
    }
    handled.current = true;
    setVisible(false);
    setError(null);
  }
  async function pickPhoto() {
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
  return {
    visible,
    scanning: visible && focused && !disabled,
    error,
    start,
    stop: () => setVisible(false),
    receive,
    pickPhoto,
    cameraFailed() {
      setVisible(false);
      setError(labels.cameraError);
    },
  };
}

export function QRReader({
  labels,
  accept,
  disabled = false,
  formats = ["qr"],
  showPhoto = true,
  inline = false,
  station = false,
  Control = Button,
}: ReaderOptions & {
  showPhoto?: boolean;
  inline?: boolean;
  Control?: typeof Button;
}) {
  const { visible, scanning, error, start, stop, receive, pickPhoto, cameraFailed } = useReader({
    labels,
    accept,
    disabled,
    formats,
    station,
  });
  const camera = scanning && (
    <CameraView
      style={{ flex: 1 }}
      facing="back"
      barcodeScannerSettings={{ barcodeTypes: formats }}
      onBarcodeScanned={(v) => receive(v.data)}
      onMountError={cameraFailed}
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
          onPress={station && visible ? stop : start}
        />
        {showPhoto && (
          <Control disabled={disabled} secondary label={labels.buttons[2]} onPress={pickPhoto} />
        )}
      </View>
      <ErrorText text={error} />
      {station ? (
        camera && (
          <View style={{ height: 170, borderRadius: 12, overflow: "hidden" }}>{camera}</View>
        )
      ) : (
        <Modal visible={visible} animationType="slide" onRequestClose={stop}>
          <View style={{ flex: 1, backgroundColor: brand.navy }}>
            {camera}
            <SafeAreaView edges={["bottom", "left", "right"]} style={{ padding: 16, gap: 8 }}>
              <ErrorText text={error} />
              <Button secondary label={labels.buttons[1]} onPress={stop} />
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
