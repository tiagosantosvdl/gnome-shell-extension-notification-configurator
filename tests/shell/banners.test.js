import * as bench from "./bench.js";

const { Main, MessageTray, banner, configure, equal, gone, place, send, shown, tray } = bench;

const POSITIONS = ["top", "center", "bottom", "fill"];
const QUICK = { enabled: true, notificationTimeout: 100, ignoreIdle: true };
const LONG = { enabled: true, notificationTimeout: 20000, ignoreIdle: true };

bench.run({
  "plays the sound of a notification once, at every position": async () => {
    for (const verticalPosition of POSITIONS) {
      configure({ display: { verticalPosition }, timeout: QUICK });
      bench.start();
      bench.sounds.length = 0;
      send("Mail", verticalPosition, { sound: "message-new-email" });
      await shown(verticalPosition);
      equal(bench.sounds, ["message-new-email"], `sounds at ${verticalPosition}`);
      await gone();
      bench.stop();
    }
  },

  "a notification that was shown counts as read, at every position": async () => {
    for (const verticalPosition of POSITIONS) {
      configure({ display: { verticalPosition }, timeout: QUICK });
      bench.start();
      send("Mail", verticalPosition);
      await gone();
      equal(bench.unread(), [], `unread at ${verticalPosition}`);
      bench.stop();
    }
  },

  "opens a critical notification at every position, and no other": async () => {
    for (const verticalPosition of POSITIONS) {
      configure({ display: { verticalPosition }, timeout: LONG });
      bench.start();
      const critical = send("Disk", `critical ${verticalPosition}`, { urgency: 2 });
      await shown(`critical ${verticalPosition}`);
      equal(banner().expanded, true, `critical at ${verticalPosition}`);
      bench.close(critical);
      await gone();
      const normal = send("Disk", `normal ${verticalPosition}`);
      await shown(`normal ${verticalPosition}`);
      equal(banner().expanded, false, `normal at ${verticalPosition}`);
      bench.close(normal);
      await gone();
      bench.stop();
    }
  },

  "hides the title row of its own banner only": async () => {
    configure({ display: { hideAppTitleRow: true }, timeout: LONG });
    bench.start();
    const first = send("App", "A", { body: "body A", pid: 1 });
    bench.close(first);
    send("App", "B", { body: "body B", pid: 2 });
    await shown("B");
    const { titleLabel, bodyBin, icon, headerContent, messageRow, buttons, _header: header } = banner();
    equal([titleLabel, bodyBin].map((label) => label.visible && label.get_parent() !== null), [true, true], "text");
    equal([icon.visible, headerContent.visible], [false, false], "title row");
    equal(messageRow.children.at(-1) === header, true, "the buttons are at the end of the row");
    equal(buttons.map((button) => button.get_parent() === header), [true, true], "the buttons are still there");
  },

  "colours each banner once, and none after stopping or with the colours off": async () => {
    configure({ timeout: LONG });
    bench.start();
    for (let size = 10; size < 15; size++) configure({ timeout: LONG, colors: { theme: { titleFontSize: size } } });
    send("App", "A");
    await shown("A");
    equal(banner().titleLabel.styleCount, 1, "styled once");
    equal(/font-size: 14px/.test(banner().titleLabel.style), true, "with the last settings");
    equal((banner().style.match(/background/g) ?? []).length, 1, "one background");
    bench.stop();
    tray.getSources().forEach((source) => source.destroy());
    await gone();
    send("App", "B");
    await shown("B");
    equal([banner().style, banner().titleLabel.style], [null, null], "after stopping");
    tray.getSources().forEach((source) => source.destroy());
    await gone();
    configure({ timeout: LONG, colors: { enabled: false } });
    bench.start();
    send("App", "C");
    await shown("C");
    equal([banner().style, banner().titleLabel.style], [null, null], "switched off");
  },

  "stopping puts banners where GNOME Shell had them": async () => {
    Main.messageTray.bannerAlignment = 1;
    configure({ display: { notificationPosition: "right", verticalPosition: "bottom" } });
    bench.start();
    bench.stop();
    equal(place(), [1, 1], "after stopping");
    Main.messageTray.bannerAlignment = 2;
  },

  "a banner leaves the space for the next one at its full size": async () => {
    for (const verticalPosition of POSITIONS) {
      configure({ display: { verticalPosition }, timeout: QUICK });
      bench.start();
      send("App", verticalPosition);
      await shown(verticalPosition);
      equal([tray._bannerBin.scale_x, tray._bannerBin.scale_y], [1, 1], `size at ${verticalPosition}`);
      await gone();
      // (GNOME Shell 46 to 48 never set it)
      equal([tray._bannerBin.scale_x, tray._bannerBin.scale_y], [1, 1], `size after ${verticalPosition}`);
      bench.stop();
    }
  },

  "an update after its banner was removed causes no error": async () => {
    configure({ display: { verticalPosition: "bottom" }, timeout: LONG });
    bench.start();
    const id = send("App", "A");
    await shown("A");
    tray.bannerBlocked = true;
    bench.close(id);
    tray.bannerBlocked = false;
    send("App", "B");
    await shown("B");
    equal(MessageTray.State.SHOWN, tray._notificationState, "the next one is shown");
  },
});
