import Clutter from "gi://Clutter";
import type St from "gi://St";
import { InjectionManager } from "resource:///org/gnome/shell/extensions/extension.js";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import * as MessageTray from "resource:///org/gnome/shell/ui/messageTray.js";
import { MessageTrayManager } from "../managers/message-tray/manager.js";
import { NotificationDaemonManager } from "../managers/notification-daemon/manager.js";
import { textOf } from "../managers/notification-text.js";
import { SourceManager } from "../managers/source/manager.js";
import { ActivateAdapter } from "../managers/window-attention/activate.js";
import { WindowAttentionManager } from "../managers/window-attention/manager.js";
import type { Position, SettingsManager, VerticalPosition } from "../utils/settings.js";
import { getBannerBin, styleBanner } from "./notification-widgets.js";

const ANIMATION_TIME = 200;

const HORIZONTAL_ALIGNMENTS: Record<Position, Clutter.ActorAlign> = {
  fill: Clutter.ActorAlign.FILL,
  left: Clutter.ActorAlign.START,
  right: Clutter.ActorAlign.END,
  center: Clutter.ActorAlign.CENTER,
};

const VERTICAL_ALIGNMENTS: Record<VerticalPosition, Clutter.ActorAlign> = {
  fill: Clutter.ActorAlign.FILL,
  top: Clutter.ActorAlign.START,
  bottom: Clutter.ActorAlign.END,
  center: Clutter.ActorAlign.CENTER,
};

export class NotificationsManager {
  private injectionManager = new InjectionManager();
  private messageTrayManager: MessageTrayManager;
  private notificationDaemonManager: NotificationDaemonManager;
  private sourceManager: SourceManager;
  private windowAttentionManager = new WindowAttentionManager();
  private bannerSignalId = 0;
  /** Where the Shell puts banners */
  private shellAlignment = Clutter.ActorAlign.CENTER;

  constructor(private settingsManager: SettingsManager) {
    this.messageTrayManager = new MessageTrayManager(settingsManager);
    this.notificationDaemonManager = new NotificationDaemonManager(settingsManager);
    this.sourceManager = new SourceManager(settingsManager);
    new ActivateAdapter(settingsManager).register(this.windowAttentionManager);
  }

  enable() {
    this.shellAlignment = Main.messageTray.bannerAlignment;
    this.placeBanners();
    this.settingsManager.onChanged(() => this.placeBanners());
    this.patchAnimations();
    this.bannerSignalId = getBannerBin().connect("child-added", (_bin, banner) => this.prepareBanner(banner as St.Widget));

    this.messageTrayManager.enable();
    this.notificationDaemonManager.enable();
    this.sourceManager.enable();
    this.windowAttentionManager.enable();
  }

  disable() {
    this.windowAttentionManager.dispose();
    this.sourceManager.disable();
    this.notificationDaemonManager.disable();
    this.messageTrayManager.disable();

    if (this.bannerSignalId) getBannerBin().disconnect(this.bannerSignalId);
    this.bannerSignalId = 0;
    this.injectionManager.clear();
    this.alignBanners(this.shellAlignment, Clutter.ActorAlign.START);
  }

  private alignBanners(horizontal: Clutter.ActorAlign, vertical: Clutter.ActorAlign) {
    Main.messageTray.bannerAlignment = horizontal;
    getBannerBin().set_y_align(vertical);
  }

  private placeBanners(
    horizontal = this.settingsManager.display?.notificationPosition,
    vertical = this.settingsManager.display?.verticalPosition,
  ) {
    this.alignBanners(
      horizontal ? HORIZONTAL_ALIGNMENTS[horizontal] : this.shellAlignment,
      vertical ? VERTICAL_ALIGNMENTS[vertical] : Clutter.ActorAlign.START,
    );
  }

  private prepareBanner(banner: St.Widget) {
    const { _notification: notification } = Main.messageTray as unknown as MessageTray.MessageTrayProto;
    const configuration = notification && this.settingsManager.configurationFor(textOf(notification));
    if (!configuration) {
      this.placeBanners();
      return;
    }
    this.placeBanners(configuration.position, configuration.verticalPosition);
    styleBanner(banner, configuration);
  }

  /** The Shell slides banners in and out at the top edge: anywhere else they only fade and grow. */
  private patchAnimations() {
    const prototype = MessageTray.MessageTray.prototype as unknown as MessageTray.MessageTrayProto;
    const isAtTop = () => {
      const alignment = getBannerBin().get_y_align();
      return alignment === Clutter.ActorAlign.START || alignment === Clutter.ActorAlign.FILL;
    };

    this.injectionManager.overrideMethod(
      prototype,
      "_showNotification",
      (original) =>
        function (this: MessageTray.MessageTrayProto) {
          original.call(this);
          if (!isAtTop()) this._bannerBin.y = 0;
        },
    );

    this.injectionManager.overrideMethod(
      prototype,
      "_updateShowingNotification",
      (original) =>
        function (this: MessageTray.MessageTrayProto) {
          const notification = this._notification;
          if (isAtTop() || !notification) {
            original.call(this);
            return;
          }

          // As in GNOME Shell js/ui/messageTray.js, except for the animation.
          notification.acknowledged = true;
          notification.playSound();
          if (notification.urgency === MessageTray.Urgency.CRITICAL || notification.source?.policy.forceExpanded) {
            this._expandBanner(true);
          }

          this._notificationState = MessageTray.State.SHOWING;
          this._bannerBin.remove_all_transitions();
          this._bannerBin.set_pivot_point(0.5, 0.5);
          this._bannerBin.scale_x = 0.9;
          this._bannerBin.scale_y = 0.9;
          this._bannerBin.ease({
            opacity: 255,
            scale_x: 1,
            scale_y: 1,
            duration: ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
              this._notificationState = MessageTray.State.SHOWN;
              this._showNotificationCompleted();
              this._updateState();
            },
          });
        },
    );

    this.injectionManager.overrideMethod(
      prototype,
      "_hideNotification",
      (original) =>
        function (this: MessageTray.MessageTrayProto, animate) {
          if (isAtTop()) {
            original.call(this, animate);
            return;
          }

          this._notificationFocusGrabber.ungrabFocus();
          this._banner?.disconnectObject(this);
          this._resetNotificationLeftTimeout();
          this._bannerBin.remove_all_transitions();

          this._notificationState = MessageTray.State.HIDING;
          this._bannerBin.ease({
            opacity: 0,
            scale_x: 0.9,
            scale_y: 0.9,
            duration: animate ? ANIMATION_TIME : 0,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => {
              this._bannerBin.scale_x = 1;
              this._bannerBin.scale_y = 1;
              this._notificationState = MessageTray.State.HIDDEN;
              this._hideNotificationCompleted();
              this._updateState();
            },
          });
        },
    );
  }
}
