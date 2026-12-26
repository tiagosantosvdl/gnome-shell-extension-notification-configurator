import type { Notification } from "resource:///org/gnome/shell/ui/messageTray.js";
import type { NotificationText } from "../utils/matching.js";

export function textOf(notification: Notification): NotificationText {
  return {
    appName: notification.source?.title ?? "",
    title: notification.title ?? "",
    body: notification.body ?? "",
    bodyIsMarkup: notification.useBodyMarkup,
  };
}
