import assert from "node:assert/strict";
import { test } from "node:test";
import { extension } from "./extension.mjs";

const { SettingsManager } = await extension("utils/settings.js");
const { mergeConfiguration, parseConfigurationImport } = await extension("utils/sync.js");
const { colorStyle, textStyle } = await extension("shell/styles.js");

const matcher = { appName: "Chat", title: "", body: "" };
const file = (contents) => JSON.stringify({ version: 1, ...contents });

test("an exported configuration can be imported again", () => {
  const global = SettingsManager.defaultGlobalConfiguration();
  global.display.verticalPosition = "bottom";
  const pattern = SettingsManager.defaultPatternConfiguration(matcher);
  pattern.filtering = { enabled: true, action: "close" };
  const imported = parseConfigurationImport(file({ global, patterns: [pattern] }));
  assert.deepEqual(mergeConfiguration(SettingsManager.defaultGlobalConfiguration(), imported.global), global);
  assert.deepEqual(mergeConfiguration(SettingsManager.defaultPatternConfiguration(), imported.patterns[0]), pattern);
});

test("a file with anything else is refused", () => {
  for (const contents of [
    "{", "[]", "null", '{"version": 2, "global": {}}', '{"version": 1}',
    file({ global: { unknown: true } }),
    file({ global: { enabled: "yes" } }),
    file({ global: { display: { verticalPosition: "behind" } } }),
    file({ patterns: {} }),
    file({ patterns: [{}] }),
    file({ patterns: [{ matcher: { appName: "Chat" } }] }),
    '{"version": 1, "global": {"__proto__": {"enabled": true}}}',
  ]) {
    assert.throws(() => parseConfigurationImport(contents), Error, contents);
  }
});

test("styles hold colours and sizes only", () => {
  assert.equal(colorStyle("background", [1, 0, 0.5, 1]), "background: #ff0080;");
  assert.equal(colorStyle("color", [0, 0, 0, 0.5]), "color: #00000080;");
  assert.equal(textStyle([1, 1, 1, 1], 12), "color: #ffffff; font-size: 12px;");
});
