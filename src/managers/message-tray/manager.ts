import { InjectionManager } from "resource:///org/gnome/shell/extensions/extension.js";
import * as MessageTray from "resource:///org/gnome/shell/ui/messageTray.js";
import type { SettingsManager } from "../../utils/settings.js";
import { createFullscreenHook } from "./fullscreen.js";
import { TimeoutAdapter } from "./timeout.js";
import { UpdateManager } from "./updates.js";

export type UpdateStateHook = (original: () => void) => void;

export class MessageTrayManager {
  private injectionManager = new InjectionManager();

  private updateManager: UpdateManager;

  constructor(private settingsManager: SettingsManager) {
    this.updateManager = new UpdateManager(settingsManager);
  }

  enable() {
    const prototype = MessageTray.MessageTray.prototype as unknown as MessageTray.MessageTrayProto;
    const updateInFullscreen = createFullscreenHook(this.settingsManager);
    const timeouts = new TimeoutAdapter(this.settingsManager);
    this.updateManager.enable(prototype);

    this.injectionManager.overrideMethod(
      prototype,
      "_updateState",
      (original) =>
        function (this: MessageTray.MessageTrayProto) {
          timeouts.updatePresence(this);
          updateInFullscreen(() => original.call(this));
        },
    );

    this.injectionManager.overrideMethod(
      prototype,
      "_showNotificationCompleted",
      (original) =>
        function (this: MessageTray.MessageTrayProto) {
          const duration = timeouts.durationFor(this);
          if (duration && this._notification?.urgency !== MessageTray.Urgency.CRITICAL) {
            this._updateNotificationTimeout(duration);
          } else {
            original.call(this);
          }
        },
    );

    // The Shell gives a user who returns 2 seconds, which can be less than the time that was left.
    this.injectionManager.overrideMethod(
      prototype,
      "_onIdleMonitorBecameActive",
      (original) =>
        function (this: MessageTray.MessageTrayProto) {
          original.call(this);
          const duration = timeouts.durationFor(this);
          if (duration) this._updateNotificationTimeout(duration);
        },
    );
  }

  disable() {
    this.injectionManager.clear();
    this.updateManager.disable();
  }
}
