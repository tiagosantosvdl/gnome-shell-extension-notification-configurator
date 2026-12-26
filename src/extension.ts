import { Extension } from "resource:///org/gnome/shell/extensions/extension.js";

import { migrateRegexSchema } from "./migrations/regex.js";
import { NotificationsManager } from "./shell/notifications.js";
import { SettingsManager } from "./utils/settings.js";

export default class NotificationConfiguratorExtension extends Extension {
  private settingsManager?: SettingsManager;
  private notificationsManager?: NotificationsManager;

  enable() {
    const settings = this.getSettings();
    migrateRegexSchema(settings);

    this.settingsManager = new SettingsManager(settings);
    this.notificationsManager = new NotificationsManager(this.settingsManager);
    try {
      this.notificationsManager.enable();
    } catch (error) {
      // GNOME Shell does not stop an extension that failed to start.
      this.disable();
      throw error;
    }
  }

  disable() {
    this.settingsManager?.dispose();
    this.notificationsManager?.disable();
    this.settingsManager = undefined;
    this.notificationsManager = undefined;
  }
}
