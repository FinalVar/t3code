import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("react-native", () => ({
  AppState: { addEventListener: vi.fn() },
  Platform: { OS: "android" },
}));

import { createKeepAliveController } from "./android-keepalive";

function setup() {
  const native = {
    startKeepAlive: vi.fn(() => true),
    stopKeepAlive: vi.fn(() => true),
    setKeepAliveState:
      vi.fn<(title: string, text: string, count: number, background: boolean) => void>(),
  };
  const controller = createKeepAliveController(native, (count) => `${count} working`);
  return { native, controller };
}

describe("createKeepAliveController", () => {
  it("starts in the foreground and hands the background over to the service", () => {
    const { native, controller } = setup();
    controller.setBackground(false);
    expect(native.startKeepAlive).toHaveBeenCalledTimes(1);
    controller.setActiveCount(2);
    controller.setBackground(true);
    expect(native.setKeepAliveState).toHaveBeenLastCalledWith("T3 Code", "2 working", 2, true);
    expect(native.stopKeepAlive).not.toHaveBeenCalled();
    // The service may have stopped itself while away, so coming back starts it again.
    controller.setBackground(false);
    expect(native.startKeepAlive).toHaveBeenCalledTimes(2);
  });

  it("stays stopped while turned off, even when the app comes back", () => {
    const { native, controller } = setup();
    controller.setBackground(false);
    controller.setEnabled(false);
    expect(native.stopKeepAlive).toHaveBeenCalledTimes(1);
    controller.setBackground(true);
    controller.setBackground(false);
    controller.setActiveCount(1);
    expect(native.startKeepAlive).toHaveBeenCalledTimes(1);
    controller.setEnabled(true);
    expect(native.startKeepAlive).toHaveBeenCalledTimes(2);
    expect(native.setKeepAliveState).toHaveBeenLastCalledWith("T3 Code", "1 working", 1, false);
  });

  it("only tells the service when the number of working agents changes", () => {
    const { native, controller } = setup();
    controller.setBackground(false);
    native.setKeepAliveState.mockClear();
    controller.setActiveCount(0);
    controller.setActiveCount(3);
    controller.setActiveCount(3);
    expect(native.setKeepAliveState).toHaveBeenCalledTimes(1);
  });
});
