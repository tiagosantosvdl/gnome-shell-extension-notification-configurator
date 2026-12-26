import { InjectionManager } from "resource:///org/gnome/shell/extensions/extension.js";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import {
  type FdoNotificationDaemonProto,
  FdoNotificationDaemonSource,
} from "resource:///org/gnome/shell/ui/notificationDaemon.js";
import type { SettingsManager } from "../../utils/settings.js";

type SentNotification = { appName: string; title: string; body: string };

/** Gives notifications a source, and so a list entry, of their own where the settings ask for it. */
export class NotificationDaemonManager {
  private injectionManager = new InjectionManager();
  private current: SentNotification | null = null;

  constructor(private settingsManager: SettingsManager) {}

  enable() {
    const prototype = Object.getPrototypeOf(
      Main.notificationDaemon._fdoNotificationDaemon,
    ) as FdoNotificationDaemonProto;
    const setCurrent = (notification: SentNotification | null) => {
      this.current = notification;
    };
    const separateSource = (...parameters: Parameters<NotificationDaemonManager["separateSource"]>) =>
      this.separateSource(...parameters);

    this.injectionManager.overrideMethod(
      prototype,
      "NotifyAsync",
      (original) =>
        function (this: FdoNotificationDaemonProto, parameters, invocation) {
          const [appName, , , title, body] = parameters;
          setCurrent({ appName, title, body });
          try {
            return original.call(this, parameters, invocation);
          } finally {
            setCurrent(null);
          }
        },
    );
    this.injectionManager.overrideMethod(
      prototype,
      "_getSourceForApp",
      (original) =>
        function (this: FdoNotificationDaemonProto, sender, app) {
          return separateSource(sender, app, app.get_name()) ?? original.call(this, sender, app);
        },
    );
    this.injectionManager.overrideMethod(
      prototype,
      "_getSourceForPidAndName",
      (original) =>
        function (this: FdoNotificationDaemonProto, sender, pid, appName) {
          return separateSource(sender, null, appName) ?? original.call(this, sender, pid, appName);
        },
    );
  }

  disable() {
    this.injectionManager.clear();
    this.current = null;
  }

  private separateSource(
    sender: string | null | undefined,
    app: ConstructorParameters<typeof FdoNotificationDaemonSource>[1],
    appName: string | null | undefined,
  ): FdoNotificationDaemonSource | null {
    if (!this.current) return null;
    const { title, body } = this.current;
    const text = { appName: appName ?? this.current.appName, title, body, bodyIsMarkup: true };
    if (!this.settingsManager.configurationFor(text)?.notificationCenter.disableGrouping) return null;
    const source = new FdoNotificationDaemonSource(sender, app);
    Main.messageTray.add(source);
    return source;
  }
}
