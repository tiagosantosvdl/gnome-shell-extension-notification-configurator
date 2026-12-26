import GLib from "gi://GLib";
import { InjectionManager } from "resource:///org/gnome/shell/extensions/extension.js";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import {
  type MessageTrayProto,
  type Notification,
  NotificationDestroyedReason,
  Source,
  type SourceProto,
  Urgency,
} from "resource:///org/gnome/shell/ui/messageTray.js";
import {
  type EffectiveConfiguration,
  type NotificationAction,
  NOTIFICATIONS_PER_SOURCE_DEFAULT,
  type SettingsManager,
} from "../../utils/settings.js";
import { textOf } from "../notification-text.js";
import { Duplicates } from "./duplicates.js";

/** Decides what happens to each notification: shown, listed without a banner, or closed. */
export class SourceManager {
  private injectionManager = new InjectionManager();
  private duplicates = new Duplicates();
  private closing = new Set<Notification>();
  private changedSources = new Map<SourceProto, number>();
  private closingId = 0;

  constructor(private settingsManager: SettingsManager) {}

  enable() {
    const add = (source: Source, notification: Notification) => {
      const configuration = this.settingsManager.configurationFor(textOf(notification));
      if (configuration) this.process(source as SourceProto, notification, configuration);
      return configuration !== null;
    };
    this.injectionManager.overrideMethod(
      Source.prototype,
      "addNotification",
      (original) =>
        function (this: Source, notification) {
          if (!add(this, notification)) original.call(this, notification);
        },
    );
  }

  disable() {
    this.injectionManager.clear();
    this.closeNow();
  }

  private process(source: SourceProto, notification: Notification, configuration: EffectiveConfiguration) {
    // (an update of a notification adds it again)
    const isKnown = source.notifications.includes(notification);
    if (configuration.urgency.alwaysNormalUrgency) notification.urgency = Urgency.NORMAL;

    const isDuplicate =
      !isKnown &&
      configuration.rateLimiting.enabled &&
      notification.urgency !== Urgency.CRITICAL &&
      this.duplicates.repeats(source, notification, configuration.rateLimiting.notificationThreshold);
    const actions: (NotificationAction | null)[] = [
      configuration.filter,
      isDuplicate ? configuration.rateLimiting.action : null,
    ];
    if (actions.includes("close")) {
      this.close(source, notification);
      return;
    }

    this.closing.delete(notification);
    if (actions.includes("hide")) this.hide(notification);
    if (isKnown) return;
    if (!isDuplicate) this.duplicates.accept(notification);
    this.add(source, notification, configuration.notificationCenter.maximumPerSource);
  }

  private hide(notification: Notification) {
    notification.acknowledged = true;
    const tray = Main.messageTray as unknown as MessageTrayProto;
    if (tray._notification === notification) tray._expireNotification();
  }

  private add(source: SourceProto, notification: Notification, configuredMaximum: number) {
    // Adapted from GNOME Shell js/ui/messageTray.js Source.addNotification().
    const maximum = configuredMaximum > 0 ? Math.trunc(configuredMaximum) : NOTIFICATIONS_PER_SOURCE_DEFAULT;
    const expireOldest = (limit: number) => {
      while (source.notifications.length > limit) {
        source.notifications[0].destroy(NotificationDestroyedReason.EXPIRED);
      }
    };
    // A source destroys itself with its last notification, so that one stays until the new one is in.
    expireOldest(Math.max(maximum - 1, 1));

    notification.connect("destroy", source._onNotificationDestroy.bind(source));
    notification.connect("notify::acknowledged", () => {
      source.countUpdated();
      if (!notification.acknowledged) source.emit("notification-request-banner", notification);
    });
    source.notifications.push(notification);

    source.emit("notification-added", notification);
    expireOldest(maximum);
    source.emit("notification-request-banner", notification);
    source.countUpdated();
  }

  /**
   * Closes a notification the way the Shell does, so that the notification services forget it and tell its program. The
   * caller still works with the notification and its source, so this waits until it has finished.
   */
  private close(source: SourceProto, notification: Notification) {
    if (!this.closing.has(notification)) {
      this.closing.add(notification);
      notification.connect("destroy", () => {
        this.closing.delete(notification);
      });
    }
    // Its program can withdraw the notification first: the source is dealt with either way.
    if (!this.changedSources.has(source)) {
      const destroyId = source.connect("destroy", () => {
        this.changedSources.delete(source);
      });
      this.changedSources.set(source, destroyId);
    }
    this.closingId ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
      this.closingId = 0;
      this.closeNow();
      return GLib.SOURCE_REMOVE;
    });
  }

  private closeNow() {
    if (this.closingId) GLib.source_remove(this.closingId);
    this.closingId = 0;
    // (both forget what is destroyed in the meantime)
    for (const notification of this.closing) notification.destroy(NotificationDestroyedReason.EXPIRED);
    for (const [source, destroyId] of this.changedSources) {
      this.changedSources.delete(source);
      source.disconnect(destroyId);
      if (source.notifications.length === 0) source.destroy(NotificationDestroyedReason.EXPIRED);
      else source.countUpdated(); // the GTK service saves its list again
    }
  }
}
