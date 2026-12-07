import { act, createContext } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@react-navigation/elements", () => ({ HeaderHeightContext: createContext(undefined) }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));
vi.mock("../../native/native-layout-metrics", () => ({
  useNativeColumnLayoutMetrics: () => null,
}));
vi.mock("./useToolbarLayout", () => ({
  useToolbarLayout: () => ({ height: 56, paddingTop: 24, paddingBottom: 7 }),
}));
vi.mock("../../features/layout/adaptive-workspace-context", () => ({
  useAdaptiveWorkspaceLayout: () => ({ layout: { usesSplitView: false } }),
}));
vi.mock("../../features/layout/native-mail-search-toolbar", () => ({
  NATIVE_MAIL_SEARCH_TOOLBAR_CONTENT_INSET: 0,
}));
vi.mock("../../native/use-native-mail-search-toolbar", () => ({
  useNativeMailSearchToolbar: () => false,
}));
vi.mock("../../lib/layoutMetrics", () => ({ IOS_NAV_BAR_HEIGHT: 44 }));

import { FloatingBarContext } from "./FloatingBar";
import { useBarOverlap, useContentTopInset } from "./useBarInset";

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = "";
});

function Probe() {
  return <span>{`${useBarOverlap()} ${useContentTopInset()}`}</span>;
}

function render(floating: boolean) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  act(() =>
    root.render(
      <FloatingBarContext value={floating}>
        <Probe />
      </FloatingBarContext>,
    ),
  );
  return container.textContent;
}

it("keeps Android content below an in-flow bar", () => {
  expect(render(false)).toBe("0 0");
});

it("insets Android content by the whole bar when the bar floats over it", () => {
  // Status bar padding, bar height and bottom padding: the bar's full overlap.
  expect(render(true)).toBe("87 87");
});
