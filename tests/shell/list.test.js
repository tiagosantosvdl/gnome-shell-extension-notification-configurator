import * as bench from "./bench.js";

const { Main, MessageTray, configure, equal, eventually, listedTitles, send, tray, wait } = bench;

const limit = (action, notificationThreshold = 5000) =>
  ({ rateLimiting: { enabled: true, action, notificationThreshold } });
const filter = (action, title) => ({ matcher: { title }, filtering: { enabled: true, action } });
const isForgotten = (count) => eventually(() => bench.knownCount() === count, `the services know ${count} notifications`);

bench.run({
  "lists every different message, however quickly they follow": async () => {
    configure(limit("close"));
    bench.start();
    send("Chat", "one", { pid: 1 });
    send("Chat", "two", { pid: 1 });
    send("Chat", "two", { pid: 1, body: "other text" });
    send("Firewall rules", "Rule A expired", { pid: 2 });
    send("Firewall rules", "Rule B expired", { pid: 2 });
    await wait(50);
    equal(listedTitles(), ["one", "two", "two", "Rule A expired", "Rule B expired"], "list");
  },

  "closes a repeated message, and forgets it everywhere": async () => {
    configure(limit("close"));
    bench.start();
    const first = send("Backup", "started", { pid: 1 });
    const repeated = [2, 3, 4].map((pid) => send("Backup", "started", { pid }));
    equal(repeated.every((id) => id > first), true, "each program gets a number");
    await isForgotten(1);
    equal(listedTitles(), ["started"], "list");
    equal(bench.closedIds, repeated, "their programs are told");
    equal(tray.getSources().length, 1, "no empty entries");
  },

  "leaves no empty entry when the program withdraws a message that is about to be closed": async () => {
    configure(limit("close"), [filter("close", "spam")]);
    bench.start();
    send("Backup", "started", { pid: 1 });
    bench.close(send("Backup", "started", { pid: 2 }));
    bench.sendFromApplication("org.example.App", "one", "spam");
    bench.withdrawFromApplication("org.example.App", "one");
    await wait(50);
    equal(tray.getSources().map((source) => source.notifications.length), [1], "entries");
  },

  "a message without a banner does not silence the same one with a banner": async () => {
    configure(limit("close"));
    bench.start();
    const quiet = send("Backup", "failed", { pid: 66, urgency: 0 });
    send("Backup", "failed", { pid: 2 });
    await bench.shown("failed");
    bench.close(quiet);
    equal(listedTitles(), ["failed"], "list");
  },

  "accepts a repeated message after the time in the settings": async () => {
    configure(limit("close", 200));
    bench.start();
    send("Backup", "started");
    await wait(300);
    send("Backup", "started");
    await wait(50);
    equal(listedTitles(), ["started", "started"], "list");
  },

  "a clock that is set back silences nothing": async () => {
    configure(limit("close", 200));
    bench.start();
    const { now } = Date;
    try {
      send("Backup", "started");
      Date.now = () => now() - 3600000;
      await wait(300);
      send("Backup", "started");
      await wait(50);
      equal(listedTitles(), ["started", "started"], "list");
    } finally {
      Date.now = now;
    }
  },

  "lists a repeated message without a banner when the action is to hide": async () => {
    configure(limit("hide"));
    bench.start();
    send("Backup", "started", { pid: 1 });
    send("Backup", "started", { pid: 2 });
    equal(listedTitles(), ["started", "started"], "list");
    equal(tray.queueCount, 0, "no second banner");
  },

  "never drops a critical message, or one whose earlier copy is gone": async () => {
    configure(limit("close"));
    bench.start();
    send("Disk", "failing", { urgency: 2 });
    send("Disk", "failing", { urgency: 2 });
    const id = send("Drive", "unplug it");
    bench.close(id);
    send("Drive", "unplug it");
    await wait(50);
    equal(listedTitles(), ["failing", "failing", "unplug it"], "list");
  },

  "a program cannot silence GNOME Shell or another program by its name": async () => {
    configure(limit("close"));
    bench.start();
    send("System", "You can now unplug the device", { pid: 66 });
    send("Other", "Hello", { pid: 66 });
    const source = MessageTray.getSystemSource();
    source.addNotification(new MessageTray.Notification({ source, title: "You can now unplug the device", body: "" }));
    send("Mail", "Hello", { pid: 7 });
    await wait(50);
    equal(source.notifications.length, 1, "message of the Shell");
    equal(listedTitles().filter((title) => title === "Hello").length, 2, "messages of two programs");
  },

  "keeps the last state of a GTK application that updates its notification": async () => {
    configure(limit("close"));
    bench.start();
    for (const title of ["10%", "50%", "50%", "90%", "90%"]) bench.sendFromApplication("org.test.Copy", "progress", title);
    await wait(50);
    equal(listedTitles(), ["90%"], "list");
    equal(bench.titlesAfterLogin(), ["90%"], "saved for the next login");
    bench.withdrawFromApplication("org.test.Copy", "progress");
    equal([listedTitles(), bench.knownCount(), tray.getSources().length], [[], 0, 0], "after the application withdrew it");
  },

  "a closed notification of a GTK application does not return at the next login": async () => {
    configure({}, [filter("close", "spam")]);
    bench.start();
    bench.sendFromApplication("org.test.Shop", "a", "spam 1");
    bench.sendFromApplication("org.test.Shop", "b", "order sent");
    bench.sendFromApplication("org.test.Shop", "c", "spam 2");
    await isForgotten(1);
    equal(listedTitles(), ["order sent"], "list");
    equal(bench.titlesAfterLogin(), ["order sent"], "saved for the next login");
  },

  "closes what a filter closes, also when an update makes it match": async () => {
    configure({}, [filter("close", "spam")]);
    bench.start();
    send("Shop", "spam", { urgency: 2 });
    const id = send("Shop", "order", { pid: 2 });
    await isForgotten(1);
    send("Shop", "spam again", { id, pid: 2 });
    await isForgotten(0);
    equal([listedTitles(), tray.getSources().length], [[], 0], "list");
    await eventually(() => bench.banner() === null, "no banner");
  },

  "keeps the newest notifications of an application, for any maximum": async () => {
    for (const maximumPerSource of [1, 2, 3]) {
      configure({ notificationCenter: { maximumPerSource } });
      bench.start();
      const sent = ["a", "b", "c", "d", "e"];
      for (const title of sent) send("Chat", title);
      equal(listedTitles(), sent.slice(-maximumPerSource), `maximum ${maximumPerSource}`);
      equal(bench.knownCount(), maximumPerSource, "the services know no others");
      tray.getSources().forEach((source) => source.destroy());
      bench.stop();
    }
  },

  "gives matching notifications an entry of their own": async () => {
    configure({}, [
      { matcher: { appName: "Chat" }, overrides: { notificationCenter: true }, notificationCenter: { disableGrouping: true } },
    ]);
    bench.start();
    for (const title of ["a", "b"]) send("Chat", title);
    for (const title of ["c", "d"]) send("Mail", title, { pid: 2 });
    equal(tray.getSources().map((source) => source.count), [1, 1, 2], "entries");
  },

  "an application can use its notification and source after adding it": async () => {
    configure({}, [filter("close", "spam")]);
    bench.start();
    const source = new MessageTray.Source({ title: "Extension" });
    let isDestroyed = false;
    source.connect("destroy", () => {
      isDestroyed = true;
    });
    Main.messageTray.add(source);
    const notification = new MessageTray.Notification({ source, title: "spam" });
    source.addNotification(notification);
    notification.set({ title: "spam", body: "more" });
    source.addNotification(notification);
    equal(isDestroyed, false, "it still works with them");
    await eventually(() => isDestroyed, "an entry without notifications goes");
  },

  "a notification that is changed before it is closed stays": async () => {
    configure({}, [filter("close", "spam")]);
    bench.start();
    const id = send("Shop", "spam");
    send("Shop", "order", { id });
    await wait(50);
    equal([listedTitles(), bench.closedIds], [["order"], []], "list");
  },

  "forced normal urgency applies to updates too": async () => {
    configure({ urgency: { alwaysNormalUrgency: true } });
    bench.start();
    const id = send("App", "A", { urgency: 2 });
    send("App", "B", { id, urgency: 2 });
    equal(bench.listed().map(({ urgency }) => urgency), [MessageTray.Urgency.NORMAL], "urgency");
  },

  "stopping finishes what was being closed, and leaves GNOME Shell as it was": async () => {
    const prototypes = [
      MessageTray.Source.prototype,
      MessageTray.MessageTray.prototype,
      Object.getPrototypeOf(Main.notificationDaemon._fdoNotificationDaemon),
      Object.getPrototypeOf(Main.notificationDaemon._gtkNotificationDaemon),
      Object.getPrototypeOf(Main.windowAttentionHandler),
    ];
    const methods = () => prototypes.flatMap((prototype) =>
      Object.entries(Object.getOwnPropertyDescriptors(prototype)).map(([name, { value }]) => ({ name, value })));
    const before = methods();
    configure({}, [filter("close", "spam")]);
    bench.start();
    send("Shop", "spam");
    const id = send("Shop", "order", { pid: 2 });
    bench.stop();
    equal([listedTitles(), bench.knownCount(), tray.getSources().length], [["order"], 1, 1], "nothing is left over");
    const changed = methods().filter(({ name, value }) =>
      !before.some((old) => old.name === name && old.value === value));
    equal([before.length > 50, changed.map(({ name }) => name)], [true, []], "methods");
    send("Shop", "spam", { id, pid: 2 });
    equal(listedTitles(), ["spam"], "no filter after stopping");
  },

  "activates a window that asks for attention only when its pattern says so": async () => {
    const window = (name, title) => ({
      app: { get_name: () => name, get_icon: () => null, get_app_info: () => null, get_id: () => `${name}.desktop` },
      connectObject() {},
      disconnectObject() {},
      get_title: () => title,
      get_wm_class: () => null,
      get_workspace: () => null,
      activate() {},
      has_focus: () => false,
      is_skip_taskbar: () => false,
    });
    configure({}, [
      { matcher: { body: "text" }, overrides: { windowAttention: true }, windowAttention: { activateInstead: true } },
      { matcher: { appName: "Editor" }, overrides: { windowAttention: true }, windowAttention: { activateInstead: true } },
    ]);
    bench.start();
    const [editor, player] = [window("Editor", "a.txt"), window("Player", "song")];
    Main.activatedWindows.length = 0;
    const { display } = globalThis.global;
    display.emit("window-demands-attention", editor);
    display.emit("window-demands-attention", player);
    equal(Main.activatedWindows.map((activated) => activated === editor), [true], "activated");
    equal(listedTitles(), ["Player"], "notified");
  },
});
