import * as Main from "resource:///org/gnome/shell/ui/main.js";
import type { SettingsManager } from "../../utils/settings.js";
import type { UpdateStateHook } from "./manager.js";

/** Lets the message tray show banners over a full-screen window. */
export function createFullscreenHook(settingsManager: SettingsManager): UpdateStateHook {
  return (original) => {
    const monitor = Main.layoutManager.primaryMonitor;
    if (!monitor || !settingsManager.display?.enableFullscreen) {
      original();
      return;
    }

    const prototype = Object.getPrototypeOf(monitor) as object;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "inFullscreen");
    if (!descriptor) {
      original();
      return;
    }
    Object.defineProperty(prototype, "inFullscreen", { get: () => false, configurable: true });
    try {
      original();
    } finally {
      Object.defineProperty(prototype, "inFullscreen", descriptor);
    }
  };
}
