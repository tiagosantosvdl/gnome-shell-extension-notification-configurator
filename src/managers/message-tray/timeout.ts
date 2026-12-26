import { type MessageTrayProto, State } from "resource:///org/gnome/shell/ui/messageTray.js";
import type { SettingsManager } from "../../utils/settings.js";
import { textOf } from "../notification-text.js";

/** GLib keeps the length of a timer in 32 bits. */
const LONGEST_TIMEOUT = 2 ** 31 - 1;

/** How long the banner that is shown stays, when the settings say so. */
export class TimeoutAdapter {
  constructor(private settingsManager: SettingsManager) {}

  /** Milliseconds, 0 for a banner that stays, or null for the Shell's own time. */
  durationFor(tray: MessageTrayProto): number | null {
    const timeout = this.timeoutFor(tray);
    return timeout ? Math.min(Math.max(timeout.notificationTimeout, 0), LONGEST_TIMEOUT) : null;
  }

  /** The Shell keeps a banner for as long as it thinks that nobody is there to see it. */
  updatePresence(tray: MessageTrayProto) {
    const timeout = this.timeoutFor(tray);
    if (!timeout) return;
    // A session that becomes busy still ends a banner that stays.
    if (timeout.notificationTimeout <= 0) tray._userActiveWhileNotificationShown = tray._busy;
    else if (timeout.ignoreIdle) tray._userActiveWhileNotificationShown = true;
  }

  private timeoutFor(tray: MessageTrayProto) {
    // A notification that was removed is gone, also while its banner is still there.
    const isShown = tray._notificationState === State.SHOWING || tray._notificationState === State.SHOWN;
    if (!tray._notification || !isShown || tray._notificationRemoved) return null;
    const timeout = this.settingsManager.configurationFor(textOf(tray._notification))?.timeout;
    return timeout?.enabled ? timeout : null;
  }
}
