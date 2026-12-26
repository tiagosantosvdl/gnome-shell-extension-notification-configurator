// The parts of a banner, in the places where GNOME Shell has them. tests/shell_test.py adds its Source class.
import Gio from "gi://Gio"; // eslint-disable-line no-unused-vars -- used by the Shell's Source class
import GObject from "gi://GObject";
import { Actor } from "../../gi/Clutter.js";

function row(...children) {
  const actor = new Actor();
  for (const child of children) actor.add_child(child);
  return actor;
}

export const NotificationMessage = GObject.registerClass(class NotificationMessage extends Actor {
  _init(notification) {
    super._init();
    this.notification = notification;
    this.expanded = false;
    this.sourceLabel = new Actor({ text: notification.source.title });
    this.timeLabel = new Actor({ text: "now" });
    this.titleLabel = new Actor({ text: notification.title });
    this.bodyBin = new Actor({ text: notification.body });
    this.icon = new Actor();
    this.headerContent = row(this.sourceLabel, this.timeLabel);
    this.buttons = [new Actor(), new Actor()];
    this._header = row(this.icon, this.headerContent, ...this.buttons);
    this._header.expandButton = this.buttons[0];
    this.messageRow = row(new Actor(), row(this.titleLabel, this.bodyBin));
    this.add_child(row(this._header, this.messageRow));
  }

  expand() { this.expanded = true; }
  unexpand() { this.expanded = false; }
});
