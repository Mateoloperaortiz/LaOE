import { useNavigationContainerRef } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import type { Tab } from "./MemberNavigation";
import { isLocalRoute } from "./routes";

export type StackParams = { Home: { path: string }; Detail: { path: string } };

/** La pila de la app y sus pestañas: `root` es la pestaña y `path` lo que se ve encima. */
export function useMemberNavigation(tabs: Tab[], start: string) {
  const [root, setRoot] = useState(start);
  const [path, setPath] = useState(start);
  const navigation = useNavigationContainerRef<StackParams>();
  const stacks = useRef(new Map<string, string[]>());
  const choose = useCallback(
    (tab: string) => {
      if (!navigation.isReady()) return;
      const state = navigation.getRootState();
      if (!state) return;
      const current = state.routes.map((route) => (route.params as StackParams["Home"]).path);
      stacks.current.set(current[0], current);
      const next = tab === current[0] ? [tab] : (stacks.current.get(tab) ?? [tab]);
      navigation.reset({
        index: next.length - 1,
        routes: next.map((p, i) => ({ name: i ? "Detail" : "Home", params: { path: p } })),
      });
      setRoot(tab);
      setPath(next[next.length - 1]);
    },
    [navigation],
  );
  const open = useCallback(
    (p: string) => {
      if (!navigation.isReady() || !isLocalRoute(p)) return;
      if (tabs.some((tab) => tab.path === p)) {
        choose(p);
        return;
      }
      if (navigation.getCurrentRoute()?.params?.path !== p)
        navigation.dispatch({ type: "PUSH", payload: { name: "Detail", params: { path: p } } });
    },
    [choose, navigation, tabs],
  );
  const onStateChange = () => {
    const current = navigation.getCurrentRoute()?.params?.path;
    if (current) setPath(current);
  };
  return { navigation, root, path, choose, open, onStateChange };
}
