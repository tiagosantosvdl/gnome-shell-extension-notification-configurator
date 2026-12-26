// GNOME Shell's own message tray and notification services, taken from the installed Shell by tests/shell_test.py, with
// the compiled extension. The stand-ins draw nothing; the session bus and the settings are private to the test.
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import System from "system";
import { Actor } from "./gi/Clutter.js";
import { apps } from "./gi/Shell.js";
import * as SignalTracker from "./shell/misc/signalTracker.js";

GObject.gtypeNameBasedOnJSPath = true;
globalThis._ = (text) => text;
String.prototype.format = globalThis.imports.format.format;
GObject.Object.prototype.connectObject = function (...parameters) {
  SignalTracker.connectObject(this, ...parameters);
};
GObject.Object.prototype.disconnectObject = function (object) {
  SignalTracker.disconnectObject(this, object);
};
SignalTracker.registerDestroyableType(Actor);

const Display = GObject.registerClass({
  Signals: {
    "in-fullscreen-changed": {},
    "window-demands-attention": { param_types: [GObject.TYPE_JSOBJECT] },
    "window-marked-urgent": { param_types: [GObject.TYPE_JSOBJECT] },
  },
}, class Display extends GObject.Object {
  get_sound_player() {
    return { play_from_theme: (name) => sounds.push(name), play_from_file: (file) => sounds.push(file.get_path()) };
  }
});

const Stage = GObject.registerClass(class Stage extends GObject.Object {
  get_key_focus() { return null; }
  get_actor_at_pos() { return null; }
  set_key_focus() {}
});

/** What the test sees of the outside world. */
export const sounds = [];
export const closedIds = [];
export const user = { idleTime: 0, pointer: [0, 0] };
let savedNotifications = [];

globalThis.global = {
  connect() {},
  connect_after() {},
  backend: {
    get_core_idle_monitor: () => ({ get_idletime: () => user.idleTime, add_user_active_watch() {} }),
  },
  compositor: { disable_unredirect() {}, enable_unredirect() {} },
  create_app_launch_context: () => ({ get_startup_notify_id: () => "" }),
  display: new Display(),
  get_current_time: () => 0,
  get_persistent_state: () => null,
  get_pointer: () => [...user.pointer, 0],
  set_persistent_state: (_name, value) => {
    savedNotifications = value.deepUnpack();
  },
  stage: new Stage(),
};
globalThis.sessionBus = { own_name() {}, unwatch_name() {}, watch_name: () => 0 };
Gio.DBusExportedObject.wrapJSObject = () => ({
  export() {},
  emit_signal: (name, value) => {
    if (name === "NotificationClosed") closedIds.push(value.deepUnpack()[0]);
  },
});
export const Main = await import("./shell/ui/main.js");
export const MessageTray = await import("./shell/ui/messageTray.js");
const { NotificationDaemon } = await import("./shell/ui/notificationDaemon.js");
const { WindowAttentionHandler } = await import("./shell/ui/windowAttentionHandler.js");
const { SettingsManager } = await import("./extension/utils/settings.js");
const { NotificationsManager } = await import("./extension/shell/notifications.js");

export const { Urgency } = MessageTray;
export const tray = new MessageTray.MessageTray();
Main.setMessageTray(tray);
const daemon = new NotificationDaemon();
Main.setServices(daemon, new WindowAttentionHandler());

const schemas = Gio.SettingsSchemaSource.new_from_directory(
  Gio.File.new_for_uri(import.meta.url).get_parent().get_child("schemas").get_path(), null, false,
);
const settings = new Gio.Settings({
  settings_schema: schemas.lookup("org.gnome.shell.extensions.notification-configurator", false),
  backend: Gio.memory_settings_backend_new(),
});

function merge(defaults, changes) {
  const merged = { ...defaults };
  for (const [key, value] of Object.entries(changes)) {
    const isSection = typeof value === "object" && !Array.isArray(value) && key in defaults;
    merged[key] = isSection ? merge(defaults[key], value) : value;
  }
  return merged;
}

/** Stores the default settings with these changes, and patterns made from their changes to a new pattern. */
export function configure(changes = {}, patterns = []) {
  const stored = patterns.map((pattern) => merge(SettingsManager.defaultPatternConfiguration(), pattern));
  settings.set_string("patterns", JSON.stringify(stored));
  settings.set_string("global", JSON.stringify(merge(SettingsManager.defaultGlobalConfiguration(), changes)));
}

let stopExtension = null;

export function start() {
  const settingsManager = new SettingsManager(settings);
  const notificationsManager = new NotificationsManager(settingsManager);
  notificationsManager.enable();
  stopExtension = () => {
    settingsManager.dispose();
    notificationsManager.disable();
    stopExtension = null;
  };
}

export const stop = () => stopExtension?.();

/** Sends a notification the way notify-send does, and returns its number. */
export function send(appName, title, { body = "", id = 0, pid = 1, sound, transient, urgency } = {}) {
  const hints = { "x-shell-sender-pid": new GLib.Variant("u", pid) };
  if (sound) hints["sound-name"] = new GLib.Variant("s", sound);
  if (transient) hints.transient = new GLib.Variant("b", true);
  if (urgency !== undefined) hints.urgency = new GLib.Variant("y", urgency);
  let sentId = null;
  daemon._fdoNotificationDaemon.NotifyAsync([appName, id, "", title, body, [], hints, -1], {
    return_value: (value) => {
      [sentId] = value.deepUnpack();
    },
  });
  return sentId;
}

export const close = (id) => daemon._fdoNotificationDaemon.CloseNotification(id);

/** Sends a notification the way a GTK application does. */
export function sendFromApplication(appId, notificationId, title) {
  if (!apps.has(`${appId}.desktop`)) {
    apps.set(`${appId}.desktop`, { get_name: () => appId, get_icon: () => null, get_id: () => `${appId}.desktop` });
  }
  daemon._gtkNotificationDaemon.AddNotificationAsync([appId, notificationId, { title: new GLib.Variant("s", title) }], {
    return_value() {},
  });
}

export const withdrawFromApplication = (appId, notificationId) =>
  daemon._gtkNotificationDaemon.RemoveNotificationAsync([appId, notificationId], { return_value() {} });

/** The titles GNOME Shell shows again after the next login. */
export const titlesAfterLogin = () =>
  savedNotifications.flatMap(([, notifications]) =>
    notifications.map(([, saved]) => saved.deepUnpack().title.unpack()));

/** How many notifications the services still know. */
export const knownCount = () =>
  daemon._fdoNotificationDaemon._notifications.size +
  Object.values(daemon._gtkNotificationDaemon._sources).reduce(
    (count, source) => count + Object.keys(source._notifications).length, 0,
  );

export const listed = () => tray.getSources().flatMap((source) => source.notifications);
export const listedTitles = () => listed().map(({ title }) => title);
export const unread = () => listed().filter(({ acknowledged }) => !acknowledged).map(({ title }) => title);

export const banner = () => tray._bannerBin.get_first_child();
export const shownTitle = () => banner()?.notification.title ?? null;
/** How visible the banner is, from 0 to 255. */
export const opacity = () => (banner()?.opacity ?? 0) * tray._bannerBin.opacity / 255;
export const isBannerOpen = () => tray._notificationState === MessageTray.State.SHOWN;

export const wait = (milliseconds) =>
  new Promise((resolve) => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, milliseconds, () => {
      resolve();
      return GLib.SOURCE_REMOVE;
    });
  });

export const shown = (title) => eventually(() => shownTitle() === title && isBannerOpen(), `"${title}" is shown`);
export const gone = () => eventually(() => banner() === null, "the banner is gone");

/** The place of banners: 0 fill, 1 start, 2 center, 3 end. */
export const place = () => [tray._bannerBin.get_x_align(), tray._bannerBin.get_y_align()];

/** Calls `act`, and returns the times the Shell then sets for the banner with this title. */
export async function timesFor(title, act) {
  const times = [];
  tray._updateNotificationTimeout = function (time) {
    times.push(time);
    Object.getPrototypeOf(this)._updateNotificationTimeout.call(this, time);
  };
  try {
    act();
    await shown(title);
  } finally {
    delete tray._updateNotificationTimeout;
  }
  return times.filter((time) => time > 0);
}

/** Waits until `condition` holds: a fixed time is too short now and then on a busy computer. */
export async function eventually(condition, message) {
  for (let attempt = 0; attempt < 250; attempt++) {
    if (condition()) return;
    await wait(20);
  }
  throw new Error(`not in 5 seconds: ${message}`);
}

export function equal(actual, expected, message) {
  const [found, wanted] = [actual, expected].map((value) => JSON.stringify(value));
  if (found !== wanted) throw new Error(`${message}: ${found} instead of ${wanted}`);
}

async function clear() {
  stop();
  tray.getSources().forEach((source) => source.destroy());
  tray._notificationQueue = [];
  await eventually(() => tray._notificationState === MessageTray.State.HIDDEN, "no banner left");
  Main.sessionMode.hasNotifications = true;
  tray._busy = false;
  user.idleTime = 0;
  user.pointer = [0, 0];
  sounds.length = 0;
  closedIds.length = 0;
}

/** Runs the tests of a file one after the other; each starts without notifications and with the extension stopped. */
export function run(tests) {
  const loop = GLib.MainLoop.new(null, false);
  loop.runAsync();
  (async () => {
    let failures = 0;
    for (const [name, test] of Object.entries(tests)) {
      try {
        await test();
        await clear();
        print(`ok ${name}`);
      } catch (error) {
        failures++;
        print(`FAILED ${name}: ${error.message}\n${error.stack}`);
        await clear().catch(() => {});
      }
    }
    print(`${failures} failed`);
    loop.quit();
    System.exit(failures ? 1 : 0);
  })();
}
