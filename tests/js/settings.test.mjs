import assert from "node:assert/strict";
import { test } from "node:test";
import { extension } from "./extension.mjs";

const { SettingsManager } = await extension("utils/settings.js");

function settingsWith(global = {}, patterns = []) {
  const values = { global: JSON.stringify(global), patterns: JSON.stringify(patterns) };
  const handlers = new Map();
  return {
    handlers,
    values,
    connect(signal, handler) {
      handlers.set(signal, handler);
      return signal;
    },
    disconnect(signal) { handlers.delete(signal); },
    get_string: (key) => values[key],
    set(key, value) {
      values[key] = JSON.stringify(value);
      handlers.get(`changed::${key}`)?.();
    },
  };
}

const manager = (...parameters) => new SettingsManager(settingsWith(...parameters));
const text = (appName, title = "title", body = "body") => ({ appName, title, body });
const close = { enabled: true, action: "close" };

test("the global settings apply without a pattern", () => {
  const configuration = manager({ timeout: { notificationTimeout: 1234 } }).configurationFor(text("App"));
  assert.equal(configuration.timeout.notificationTimeout, 1234);
  assert.equal(configuration.filter, null);
});

test("each section comes from the first matching pattern that overrides it", () => {
  const configuration = manager({}, [
    { matcher: { appName: "chat" } },
    { matcher: { appName: "chat" }, overrides: { urgency: true }, urgency: { alwaysNormalUrgency: true } },
    { matcher: { appName: "mail" }, overrides: { timeout: true }, timeout: { enabled: true, notificationTimeout: 1 } },
    { matcher: { title: "hello" }, overrides: { timeout: true }, timeout: { enabled: true, notificationTimeout: 2 } },
    { matcher: { appName: "chat" }, overrides: { timeout: true }, timeout: { enabled: true, notificationTimeout: 3 } },
    { matcher: { appName: "chat" }, enabled: false, filtering: close },
    { matcher: { appName: "chat" }, filtering: { enabled: true, action: "hide" } },
  ]).configurationFor(text("Chat", "Hello you"));
  assert.equal(configuration.urgency.alwaysNormalUrgency, true);
  assert.equal(configuration.timeout.notificationTimeout, 2);
  assert.equal(configuration.filter, "hide");
});

test("the main switch turns everything off, patterns included", () => {
  const settings = manager({ enabled: false }, [{ matcher: { appName: "." }, filtering: close }]);
  assert.equal(settings.configurationFor(text("App")), null);
  assert.equal(settings.display, null);
});

test("colours and margins of a pattern replace the global ones", () => {
  const patterns = [
    { matcher: { appName: "chat" }, overrides: { colors: true }, colors: { enabled: true, theme: { titleFontSize: 9 } } },
    { matcher: { appName: "chat" }, overrides: { margins: true }, margins: { enabled: true, top: 5 } },
  ];
  const settings = manager({ colors: { enabled: false }, margins: { enabled: true, top: 1 } }, patterns);
  assert.equal(settings.configurationFor(text("Chat")).theme.titleFontSize, 9);
  assert.equal(settings.configurationFor(text("Chat")).margins.top, 5);
  assert.equal(settings.configurationFor(text("Mail")).theme, null);
  assert.equal(settings.configurationFor(text("Mail")).margins.top, 1);
});

const matches = (matcher, notification) =>
  manager({}, [{ matcher, filtering: close }]).configurationFor(notification).filter === "close";

test("a pattern matches when all of its fields match, in any case", () => {
  assert.equal(matches({ appName: "^chat$", title: "hello" }, text("Chat", "Oh HELLO")), true);
  assert.equal(matches({ appName: "^chat$", title: "hello" }, text("Chat", "Bye")), false);
  assert.equal(matches({ body: "." }, text("Chat", "title", "")), false);
});

test("a pattern without matchers, or with an invalid one, matches nothing", () => {
  assert.equal(matches({}, text("Chat")), false);
  assert.equal(matches({ appName: "  " }, text("Chat")), false);
  assert.equal(matches({ appName: "chat", title: "(" }, text("Chat")), false);
});

test("a body matches as it was sent and as it is shown", () => {
  const body = { ...text("Chat", "title", "Don&apos;t <b>open</b> the <i>door</i>"), bodyIsMarkup: true };
  assert.equal(matches({ body: "don't open the door" }, body), true);
  assert.equal(matches({ body: "<b>open</b>" }, body), true);
  assert.equal(matches({ body: "don't" }, { ...body, bodyIsMarkup: false }), false);
});

test("a window has no body, so only its other fields count", () => {
  const window = (appName) => ({ appName, title: "a.txt", body: null });
  assert.equal(matches({ body: "text" }, window("Editor")), false);
  assert.equal(matches({ appName: "editor", body: "text" }, window("Editor")), true);
  assert.equal(matches({ appName: "editor" }, window("")), false);
});

test("a very long text is compared up to a limit", () => {
  assert.equal(matches({ title: "start" }, text("Chat", `start${"x".repeat(1e6)}end`)), true);
  assert.equal(matches({ title: "end$" }, text("Chat", `start${"x".repeat(1e6)}end`)), false);
});

test("listeners hear about new settings only, and nothing after dispose", () => {
  const settings = settingsWith({ timeout: { notificationTimeout: 1 } });
  const settingsManager = new SettingsManager(settings);
  let changes = 0;
  settingsManager.onChanged(() => changes++);
  settings.handlers.get("changed::global")();
  settings.handlers.get("changed::patterns")();
  assert.equal(changes, 0);
  settings.set("global", { timeout: { notificationTimeout: 2 } });
  assert.equal(changes, 1);
  assert.equal(settingsManager.configurationFor(text("App")).timeout.notificationTimeout, 2);
  settingsManager.dispose();
  assert.equal(settings.handlers.size, 0);
});

test("damaged settings fall back to the defaults", () => {
  const settings = settingsWith();
  settings.values.global = "{";
  settings.values.patterns = '{"a": 1}';
  assert.equal(new SettingsManager(settings).configurationFor(text("App")).timeout.notificationTimeout, 4000);
  for (const patterns of [[null], [1], ["a"], [{ matcher: null, overrides: 1, filtering: [] }]]) {
    assert.equal(manager({}, patterns).configurationFor(text("App")).filter, null);
  }
});
