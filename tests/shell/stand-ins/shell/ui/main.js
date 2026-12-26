import { Monitor } from "./layout.js";

const emitter = { connect() {}, hide() {} };

export const layoutManager = {
  primaryMonitor: new Monitor(),
  panelBox: { bind_property() {} },
  addChrome() {},
  trackChrome() {},
};
export const sessionMode = { hasNotifications: true, connect() {} };
export const overview = emitter;
export const panel = { closeCalendar() {} };
export const wm = { addKeybinding() {} };
export const xdndHandler = emitter;

export const activatedWindows = [];
export const activateWindow = (window) => activatedWindows.push(window);

export let messageTray;
export let notificationDaemon;
export let windowAttentionHandler;

export function setMessageTray(tray) {
  messageTray = tray;
}

export function setServices(daemon, attentionHandler) {
  notificationDaemon = daemon;
  windowAttentionHandler = attentionHandler;
}
