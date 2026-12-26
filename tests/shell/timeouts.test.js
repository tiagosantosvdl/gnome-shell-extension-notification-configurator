import * as bench from "./bench.js";

const { Main, Urgency, banner, configure, equal, eventually, gone, place, send, shown, timesFor, tray, wait } = bench;

const QUICK = { enabled: true, notificationTimeout: 100, ignoreIdle: true };

bench.run({
  "shows a banner for the time in the settings": async () => {
    configure({ timeout: { enabled: true, notificationTimeout: 7000 } });
    bench.start();
    equal(await timesFor("A", () => send("App", "A")), [7000], "milliseconds");
  },

  "leaves the time to GNOME Shell when the override is off": async () => {
    for (const notificationTimeout of [0, 300, 7000]) {
      configure({ timeout: { enabled: false, notificationTimeout } });
      bench.start();
      const id = `id ${notificationTimeout}`;
      equal(await timesFor(id, () => send("App", id)), [4000], `with ${notificationTimeout} stored`);
      bench.stop();
      tray.getSources().forEach((source) => source.destroy());
      await gone();
    }
  },

  "a pattern has its own time, and its own position": async () => {
    configure({ timeout: { enabled: true, notificationTimeout: 7000 }, display: { notificationPosition: "right" } }, [
      { matcher: { appName: "Chat" }, overrides: { timeout: true }, timeout: { enabled: true, notificationTimeout: 9000 } },
      { matcher: { appName: "Chat" }, overrides: { display: true }, display: { notificationPosition: "left", verticalPosition: "center" } },
    ]);
    bench.start();
    equal(place(), [3, 1], "the global position before the first banner");
    equal(await timesFor("A", () => send("Chat", "A")), [9000], "the time of the pattern");
    equal(place(), [1, 2], "the position of the pattern");
  },

  "a user who returns while a banner is shown has the time in the settings to read it": async () => {
    for (const [enabled, expected] of [[true, 7000], [false, 2000]]) {
      bench.user.idleTime = 60000;
      configure({ timeout: { enabled, notificationTimeout: 7000 } });
      bench.start();
      const title = `override ${enabled}`;
      send("App", title);
      await shown(title);
      const times = await timesFor(title, () => tray._onIdleMonitorBecameActive());
      equal(times.at(-1), expected, `milliseconds with ${title}`);
      bench.stop();
      tray.getSources().forEach((source) => source.destroy());
      await gone();
    }
  },

  "time 0 keeps a banner until the user closes it, without making it critical": async () => {
    for (const verticalPosition of ["top", "bottom"]) {
      configure({ display: { verticalPosition }, timeout: { enabled: true, notificationTimeout: 0 } });
      bench.start();
      send("App", verticalPosition);
      await shown(verticalPosition);
      equal(tray._notification.urgency, Urgency.NORMAL, "the urgency stays as it was sent");
      // The timer of the Shell runs out, and the pointer moves over the banner and away
      tray._updateNotificationTimeout(20);
      await wait(100);
      equal(bench.shownTitle(), verticalPosition, "still there after the timer");
      tray._onNotificationLeftTimeout();
      await wait(100);
      equal(bench.shownTitle(), verticalPosition, "still there after the pointer left");
      tray._onIdleMonitorBecameActive();
      await wait(100);
      equal(bench.shownTitle(), verticalPosition, "still there when the user returns");
      tray._expireNotification();
      await gone();
      bench.stop();
    }
  },

  "a session that becomes busy ends a banner with time 0": async () => {
    configure({ timeout: { enabled: true, notificationTimeout: 0 } });
    bench.start();
    send("App", "A");
    await shown("A");
    tray._onStatusChanged(2);
    await gone();
    send("App", "B");
    await wait(100);
    equal(bench.shownTitle(), null, "no banner while it is busy");
    equal(bench.unread(), ["B"], "it is in the list");
  },

  "the idle setting decides whether a banner waits for the user": async () => {
    bench.user.idleTime = 60000;
    configure({ timeout: { ...QUICK, ignoreIdle: true } });
    bench.start();
    send("App", "dismissed");
    await shown("dismissed");
    await gone();
    configure({ timeout: { ...QUICK, ignoreIdle: false } });
    send("App", "waiting");
    await shown("waiting");
    await wait(300);
    equal(bench.shownTitle(), "waiting", "nobody saw it yet");
  },

  "shows banners over a full-screen window only when that is on": async () => {
    const monitor = Main.layoutManager.primaryMonitor;
    monitor.hasFullscreenWindow = true;
    try {
      configure({ display: { enableFullscreen: false } });
      bench.start();
      send("App", "A");
      await wait(100);
      equal(bench.shownTitle(), null, "off");
      configure({ display: { enableFullscreen: true } });
      send("App", "B");
      await eventually(() => banner() !== null, "a banner over the window");
      equal(monitor.inFullscreen, true, "the monitor itself is unchanged");
      Main.layoutManager.primaryMonitor = null;
      tray._updateState();
    } finally {
      monitor.hasFullscreenWindow = false;
      Main.layoutManager.primaryMonitor = monitor;
    }
  },

  "the main switch gives everything back to GNOME Shell": async () => {
    const changes = {
      display: { enableFullscreen: true, hideAppTitleRow: true, notificationPosition: "right", verticalPosition: "bottom" },
      margins: { enabled: true, top: 40 },
      timeout: { enabled: true, notificationTimeout: 300 },
    };
    const pattern = { matcher: { appName: "." }, filtering: { enabled: true, action: "close" } };
    configure(changes, [pattern]);
    bench.start();
    equal(place(), [3, 3], "on: bottom right");
    configure({ ...changes, enabled: false }, [pattern]);
    equal(place(), [2, 1], "off: top center");
    equal(await timesFor("A", () => send("App", "A")), [4000], "the time of the Shell");
    equal([place(), banner().style, banner().icon.visible], [[2, 1], null, true], "the banner of the Shell");
    send("App", "A");
    equal(bench.listedTitles(), ["A", "A"], "no limit");
  },
});
