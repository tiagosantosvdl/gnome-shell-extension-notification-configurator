import GLib from "gi://GLib";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import type { Notification, Source } from "resource:///org/gnome/shell/ui/messageTray.js";

const milliseconds = () => GLib.get_monotonic_time() / 1000;

/** Recognizes a notification that repeats one still in the list: nothing is lost when it is dropped. */
export class Duplicates {
  private accepted = new WeakMap<Notification, number>();

  accept(notification: Notification) {
    this.accepted.set(notification, milliseconds());
  }

  repeats(source: Source, notification: Notification, threshold: number): boolean {
    const since = milliseconds() - threshold;
    for (const other of [source, ...Main.messageTray.getSources()]) {
      if (!this.isSameSender(source, other)) continue;
      for (const earlier of other.notifications) {
        if (
          earlier !== notification &&
          earlier.title === notification.title &&
          earlier.body === notification.body &&
          earlier.urgency >= notification.urgency && // a low one has no banner
          (this.accepted.get(earlier) ?? Number.NEGATIVE_INFINITY) > since
        ) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * notify-send has a source for each process, so the name tells who sends. A program can choose any name: the kind of
   * source keeps it apart from the Shell's own messages.
   */
  private isSameSender(source: Source, other: Source): boolean {
    return other === source || (other.constructor === source.constructor && other.title === source.title);
  }
}
