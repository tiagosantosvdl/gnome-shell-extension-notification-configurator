// Run through preferences_test.py: the settings window in a private GTK display
// with memory settings. Every translated text is marked as «text».
import Adw from "gi://Adw";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=4.0";

import Preferences from "./extension/prefs.js";
import { SettingsManager } from "./extension/utils/settings.js";

function equal(actual, expected, message) {
  const [a, b] = [actual, expected].map((value) => JSON.stringify(value));
  if (a !== b) throw new Error(`${message}: ${a} instead of ${b}`);
}

function* widgets(root) {
  yield root;
  for (let child = root.get_first_child(); child; child = child.get_next_sibling())
    yield* widgets(child);
}

function eventually(condition, message) {
  let expired = false;
  const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 5000, () => {
    expired = true;
    return GLib.SOURCE_REMOVE;
  });
  // Wakes the loop, so that the condition is checked again without an event
  const ticks = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => GLib.SOURCE_CONTINUE);
  let result = condition();
  while (!result && !expired) {
    GLib.MainContext.default().iteration(true);
    result = condition();
  }
  if (!expired) GLib.source_remove(timer);
  GLib.source_remove(ticks);
  if (!result) throw new Error(`not in 5 seconds: ${message}`);
  return result;
}

const FOLDER = Gio.File.new_for_uri(import.meta.url).get_parent();
const temporary = (name) => FOLDER.get_child(name);
const read = (file) => new TextDecoder().decode(file.load_contents(null)[1]);
const pattern = (shortName, appName, filtering) => ({ shortName, matcher: { appName, title: "", body: "" }, filtering });

Adw.init();
const schemas = Gio.SettingsSchemaSource.new_from_directory(
  FOLDER.get_child("schemas").get_path(),
  Gio.SettingsSchemaSource.get_default(),
  false,
);
const settings = new Gio.Settings({
  settings_schema: schemas.lookup("org.gnome.shell.extensions.notification-configurator", false),
});
const savedPatterns = () => JSON.parse(settings.get_string("patterns"));
settings.set_string("patterns", JSON.stringify([pattern("Sales & support", "A<b"), pattern("", "mail", { enabled: false, action: "close" })]));

function openWindow() {
  const preferences = new Preferences();
  preferences.getSettings = () => settings;
  const window = new Adw.PreferencesWindow();
  preferences.fillPreferencesWindow(window);
  window.present();
  const find = (type, text) => [...widgets(window)].find((widget) =>
    widget instanceof type && (widget.title ?? widget.label) === `«${text}»`);
  return { window, find };
}

const dialogs = (type) => [...Gtk.Window.list_toplevels()].filter((dialog) => dialog instanceof type);

function choose({ find }, title, file) {
  find(Adw.ActionRow, title).emit("activated");
  const [chooser] = eventually(() => {
    const open = dialogs(Gtk.FileChooserDialog);
    return open.length && open;
  }, `file chooser of ${title}`);
  if (chooser.get_action() === Gtk.FileChooserAction.OPEN) chooser.set_file(file);
  eventually(() => chooser.get_file(), "the file chooser has listed its folder");
  // GTK may still be on its way to another folder; the extension gets the file of the test
  chooser.get_file = () => file;
  chooser.emit("response", Gtk.ResponseType.ACCEPT);
  eventually(() => !dialogs(Gtk.FileChooserDialog).length, "the file chooser is closed");
}

const page = openWindow();
const { window, find } = page;
eventually(() => window.get_mapped(), "the window is open");

// A pattern is shown by its name, whatever characters that has
const labels = [...widgets(window)].filter((widget) => widget instanceof Gtk.Label).map((label) => label.get_text());
for (const text of ["Sales & support", "«App Name»: A<b", "«Unnamed Pattern»", "«App Name»: mail"])
  equal(labels.includes(text), true, `"${text}" is shown`);

// Every text can be translated
const own = ["Sales & support", "«App Name»: A<b", "«App Name»: mail"];
const texts = [...widgets(window)].flatMap((widget) => {
  if (widget instanceof Adw.ComboRow)
    return [widget.title, widget.subtitle, ...Array.from({ length: widget.model.get_n_items() }, (_, i) =>
      widget.model.get_string(i))];
  if (widget instanceof Adw.PreferencesRow) return [widget.title, widget.subtitle];
  if (widget instanceof Adw.PreferencesGroup) return [widget.title, widget.description];
  return widget instanceof Gtk.Button ? [widget.label] : [];
}).filter((text) => text && !own.includes(text));
equal(texts.length > 40, true, "texts were found");
equal(texts.filter((text) => !/^«.*»$/s.test(text)), [], "texts without a translation");

// A switch is saved at once, without touching the rest
find(Adw.SwitchRow, "Enabled").set_active(false);
equal(SettingsManager.parseGlobalConfiguration(settings.get_string("global")), {
  ...SettingsManager.defaultGlobalConfiguration(),
  enabled: false,
}, "saved global settings");

// A new pattern is saved and opened
find(Gtk.Button, "New Pattern").emit("clicked");
equal(savedPatterns().map(({ matcher }) => matcher.appName), ["A<b", "mail", ""], "saved patterns");
const name = eventually(() => find(Adw.EntryRow, "Short Name"), "the new pattern is open");
name.set_text("New & <empty>");
equal(savedPatterns()[2].shortName, "New & <empty>", "name of the new pattern");
window.pop_subpage();

// The import says what a pattern does with notifications
const file = temporary("import.json");
file.replace_contents(JSON.stringify({
  version: 1,
  patterns: [
    pattern("", "mail", { enabled: true }),
    pattern("Closes", "one", { enabled: true, action: "close" }),
    pattern("Hides", "two", { enabled: true }),
    pattern("Shows", "three", { enabled: false, action: "close" }),
  ],
}), null, false, Gio.FileCreateFlags.NONE, null);
choose(page, "Import configuration", file);
const [question] = eventually(() => {
  const open = dialogs(Adw.MessageDialog);
  return open.length && open;
}, "the import question");
equal(question.heading, "«Import configuration»", question.body);
const subtitles = [...widgets(question)].filter((widget) => widget instanceof Adw.ExpanderRow)
  .map((row) => row.subtitle.split(" · ").slice(1));
equal(subtitles, [
  ["«App Name»: mail", "«Filter Action»: «Close notification»"],
  ["«App Name»: one", "«Filter Action»: «Close notification»"],
  ["«App Name»: two", "«Filter Action»: «Hide notification»"],
  ["«App Name»: three"],
], "what the import shows");
question.response("import");
eventually(() => savedPatterns().length === 6, "the patterns are imported");
question.close();

// An export is complete, also when the window is closed at once. GNOME's own handler counts the closing.
const exported = temporary("export.json");
let requests = 0;
window.connect("close-request", () => { requests++; });
choose(page, "Export configuration", exported);
window.close();
equal([requests, dialogs(Adw.PreferencesWindow).length], [1, 0], "the window closes at once");
eventually(() => exported.query_exists(null) && read(exported).endsWith("}\n"), "the export is written");
equal(JSON.parse(read(exported)).patterns.map(({ matcher }) => matcher.appName),
  ["A<b", "mail", "", "one", "two", "three"], "exported patterns");

print("Preferences checks passed");
