import * as bench from "./bench.js";

const { MessageTray, configure, equal, eventually, gone, listedTitles, send, shown, tray, wait } = bench;

const POSITIONS = ["top", "center", "bottom", "fill"];
const QUICK = { enabled: true, notificationTimeout: 100, ignoreIdle: true };
const LONG = { enabled: true, notificationTimeout: 20000, ignoreIdle: true };
const HIDE_TYPING = { matcher: { title: "typing" }, filtering: { enabled: true, action: "hide" } };
const HIDE_SECRET = { matcher: { title: "secret" }, filtering: { enabled: true, action: "hide" } };

bench.run({
  "shows a banner again when a program updates its notification": async () => {
    for (const verticalPosition of POSITIONS) {
      configure({ display: { verticalPosition }, timeout: QUICK });
      bench.start();
      const id = send("Copy", "10%", { pid: 5 });
      await shown("10%");
      await gone();
      equal(send("Copy", "90%", { id, pid: 5 }), id, "the number stays the same");
      await shown("90%");
      equal(bench.listedTitles().includes("10%"), false, "the earlier text is replaced");
      await gone();
      bench.close(id);
      bench.stop();
    }
  },

  "an update while a banner closes brings it back, and the next ones are shown": async () => {
    for (const verticalPosition of POSITIONS) {
      for (const transient of [false, true]) {
        configure({ display: { verticalPosition }, timeout: LONG });
        bench.start();
        const [first, second] = ["first", "second"].map((name) => `${name} ${verticalPosition} ${transient}`);
        const id = send("Chat", first, { pid: 1, transient });
        await shown(first);
        tray._expireNotification();
        equal(tray._notificationState, MessageTray.State.HIDING, "it closes");
        send("Chat", second, { id, pid: 1, transient });
        await shown(second);
        await wait(300);
        equal(bench.shownTitle(), second, "it stays");
        tray._expireNotification();
        await gone();
        send("Mail", first, { pid: 2 });
        await shown(first);
        tray.getSources().forEach((source) => source.destroy());
        await gone();
        bench.stop();
      }
    }
  },

  "a hidden notification stays without a banner when it is updated": async () => {
    configure({ timeout: { enabled: true, notificationTimeout: 100 } }, [HIDE_SECRET]);
    bench.start();
    const hidden = send("Notes", "secret one", { pid: 1 });
    send("Notes", "secret two", { id: hidden, pid: 1 });
    equal(bench.shownTitle(), null, "a hidden one");
    const normal = send("Notes", "public", { pid: 2 });
    await eventually(() => bench.isBannerOpen(), "a normal one is shown");
    await eventually(() => bench.banner() === null, "and gone");
    send("Notes", "secret three", { id: normal, pid: 2 });
    equal(bench.shownTitle(), null, "a normal one that becomes hidden");
    equal([listedTitles(), bench.unread()], [["secret two", "secret three"], []], "they are in the list");
    configure({}, [HIDE_SECRET]);
    const visible = send("Notes", "public again", { pid: 3 });
    await eventually(() => bench.isBannerOpen(), "the banner is open");
    send("Notes", "secret four", { id: visible, pid: 3 });
    await eventually(() => bench.banner() === null, "a banner that becomes hidden closes");
  },

  "a notification can be hidden by one update and shown by the next": async () => {
    for (const verticalPosition of POSITIONS) {
      configure({ display: { verticalPosition } }, [HIDE_TYPING]);
      bench.start();
      const id = send("Chat", "hi");
      await shown("hi");
      send("Chat", "is typing", { id });
      equal([tray._notificationState, bench.opacity()], [MessageTray.State.HIDING, 0], "nobody sees the text");
      send("Chat", "hello", { id });
      await shown("hello");
      equal(bench.opacity(), 255, "the next one is visible");
      bench.close(id);
      await gone();
      send("Mail", "new", { pid: 9 });
      await shown("new");
      equal(bench.opacity(), 255, "another program's banner is visible");
      tray.getSources().forEach((source) => source.destroy());
      await gone();
      bench.stop();
    }
  },

  "an update that a pattern hides leaves the next program's banner alone": async () => {
    for (const verticalPosition of POSITIONS) {
      for (const moment of ["opening", "open", "closing"]) {
        configure({ display: { verticalPosition }, timeout: LONG }, [HIDE_TYPING]);
        bench.start();
        const id = send("Chat", "hi");
        if (moment !== "opening") await shown("hi");
        send("Mail", "other program", { pid: 9 });
        if (moment === "closing") tray._expireNotification();
        equal(bench.shownTitle(), "hi", `${moment} at ${verticalPosition}`);
        send("Chat", "is typing", { id });
        equal(bench.opacity(), 0, `nobody sees the text, ${moment} at ${verticalPosition}`);
        await shown("other program");
        await wait(300);
        equal([bench.shownTitle(), bench.opacity()], ["other program", 255], `it stays, ${moment} at ${verticalPosition}`);
        tray.getSources().forEach((source) => source.destroy());
        await gone();
        bench.stop();
      }
    }
  },

  "updates while no banner can be shown leave the last one": async () => {
    configure({ timeout: LONG }, [HIDE_TYPING]);
    bench.start();
    const id = send("Chat", "hi");
    await shown("hi");
    tray.bannerBlocked = true;
    send("Chat", "is typing", { id });
    send("Chat", "hello", { id });
    tray.bannerBlocked = false;
    await shown("hello");
    await wait(300);
    equal(bench.shownTitle(), "hello", "it stays");
  },

  "a full queue costs no more than its first notification": async () => {
    configure({ timeout: LONG }, [HIDE_TYPING]);
    bench.start();
    for (let index = 0; index < 20; index++) send(`App ${index}`, `critical ${index}`, { urgency: 2 });
    await shown("critical 0");
    let reads = 0;
    for (const notification of tray._notificationQueue) {
      Object.defineProperty(notification, "body", { get: () => { reads++; return ""; } });
    }
    tray._updateState();
    equal([tray._notificationQueue.length, reads <= 1], [19, true], "queued, and compared at most once");
  },

  "a pattern hides updates of a notification that was there before the start": async () => {
    const id = send("Chat", "hi", { sound: "bell" });
    await shown("hi");
    tray._expireNotification();
    await gone();
    configure({}, [HIDE_TYPING]);
    bench.start();
    bench.sounds.length = 0;
    send("Chat", "is typing", { id, sound: "bell" });
    equal([bench.shownTitle(), bench.sounds], [null, []], "banner and sounds");
    equal([listedTitles(), bench.unread()], [["is typing"], []], "it is in the list");
  },
});
