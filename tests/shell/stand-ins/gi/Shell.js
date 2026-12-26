/** Installed programs, by the name of their desktop file. */
export const apps = new Map();

const tracker = { focus_app: null, get_app_from_pid: () => null, get_window_app: (window) => window.app ?? null };

export default {
  ActionMode: { NORMAL: 1, OVERVIEW: 2 },
  AppSystem: { get_default: () => ({ lookup_app: (name) => apps.get(name) ?? null }) },
  WindowTracker: { get_default: () => tracker },
  util_set_hidden_from_pick() {},
};
