import { InjectionManager } from "resource:///org/gnome/shell/extensions/extension.js";
import { type MessageTrayProto, type Notification, State } from "resource:///org/gnome/shell/ui/messageTray.js";
import type { SettingsManager } from "../../utils/settings.js";
import { textOf } from "../notification-text.js";

/** What happens to a banner when its program updates the notification. */
export class UpdateManager {
  // An InjectionManager restores a method only when it replaced it once.
  private injectionManager = new InjectionManager();
  private isInterrupted = false;

  constructor(private settingsManager: SettingsManager) {}

  enable(prototype: MessageTrayProto) {
    const isFiltered = (notification: Notification) =>
      Boolean(this.settingsManager.configurationFor(textOf(notification))?.filter);
    const isInterrupted = () => this.isInterrupted;
    const interruptHiding = (tray: MessageTrayProto) => this.interruptHiding(tray);

    this.injectionManager.overrideMethod(
      prototype,
      "_hideNotificationCompleted",
      (original) =>
        function (this: MessageTrayProto) {
          if (!isInterrupted()) original.call(this);
        },
    );

    this.injectionManager.overrideMethod(
      prototype,
      "_updateShowingNotification",
      (original) =>
        function (this: MessageTrayProto) {
          const notification = this._notification;
          if (this._notificationState !== State.HIDDEN && notification && isFiltered(notification)) {
            notification.acknowledged = true;
            // The banner has the new text already. Its container is being animated: setting its opacity would end that.
            if (this._banner) this._banner.opacity = 0;
            this._expireNotification();
            return;
          }
          if (this._banner) this._banner.opacity = 255;
          this._notificationExpired = false; // left by an earlier update while banners were blocked
          if (this._notificationState === State.HIDING) interruptHiding(this);
          original.call(this);
        },
    );

    this.injectionManager.overrideMethod(
      prototype,
      "_updateState",
      (original) =>
        function (this: MessageTrayProto) {
          // The Shell takes these out of its queue before it shows the first one.
          if (this._notificationState === State.HIDDEN) {
            for (const notification of this._notificationQueue) {
              if (!isFiltered(notification)) break;
              notification.acknowledged = true;
            }
          }
          original.call(this);
        },
    );
  }

  disable() {
    this.injectionManager.clear();
  }

  /** Stops the closing of a banner: GNOME Shell 49 and later would finish it, and go on without a banner. */
  private interruptHiding(tray: MessageTrayProto) {
    const wasUpdating = tray._updatingState;
    this.isInterrupted = true;
    tray._updatingState = true;
    try {
      tray._bannerBin.remove_all_transitions();
    } finally {
      tray._updatingState = wasUpdating;
      this.isInterrupted = false;
    }
  }
}
