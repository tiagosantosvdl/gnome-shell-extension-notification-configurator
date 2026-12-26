import type Meta from "gi://Meta";
import type Shell from "gi://Shell";
import {
  type Notification,
  Source,
  type State,
} from "resource:///org/gnome/shell/ui/messageTray.js";
import type { FdoNotificationDaemonProto as RuntimeFdoNotificationDaemonProto } from "resource:///org/gnome/shell/ui/notificationDaemon.js";
import type { NotificationDaemon as ShellNotificationDaemon } from "@girs/gnome-shell/ui/notificationDaemon";

declare module "resource:///org/gnome/shell/extensions/extension.js" {
  export * from "@girs/gnome-shell/extensions/extension";

  type CreateOverrideFunc<T> = (originalMethod: T) => T;

  export class InjectionManager {
    overrideMethod<P extends object, K extends string & keyof P>(
      prototype: P,
      methodName: K,
      createOverrideFunc: CreateOverrideFunc<P[K]>,
    ): void;
    restoreMethod<P extends object>(
      prototype: P,
      methodName: string & keyof P,
    ): void;
    clear(): void;
  }
}

declare module "resource:///org/gnome/shell/ui/main.js" {
  export * from "@girs/gnome-shell/ui/main";

  type NotificationDaemon = ShellNotificationDaemon & {
    _fdoNotificationDaemon: RuntimeFdoNotificationDaemonProto;
  };

  type WindowAttentionHandler = {
    _onWindowDemandsAttention: (
      display: Meta.Display,
      window: Meta.Window,
    ) => void;
    _windowDemandsAttentionId?: number;
    _windowMarkedUrgentId?: number;
  };

  export const notificationDaemon: NotificationDaemon;
  export const windowAttentionHandler: WindowAttentionHandler;
}

declare module "resource:///org/gnome/shell/ui/notificationDaemon.js" {
  export * from "@girs/gnome-shell/ui/notificationDaemon";

  export type FdoNotificationDaemonNotifyParams = [
    appName: string,
    replacesId: number,
    appIcon: string,
    summary: string,
    body: string,
    actions: string[],
    hints: Record<string, unknown>,
    timeout: number,
  ];

  export type FdoNotificationDaemonProto = {
    NotifyAsync: (
      params: FdoNotificationDaemonNotifyParams,
      invocation: unknown,
    ) => unknown;
    _getSourceForApp: (
      sender: string | null | undefined,
      app: Shell.App,
    ) => FdoNotificationDaemonSource;
    _getSourceForPidAndName: (
      sender: string | null | undefined,
      pid: number | null | undefined,
      appName: string | null | undefined,
    ) => FdoNotificationDaemonSource;
  };

  export class FdoNotificationDaemonSource extends Source {
    constructor(sender: string | null | undefined, app: Shell.App | null);
    processNotification(
      notification: Notification,
      appName: string,
      appIcon: string,
    ): void;
  }

  export class GtkNotificationDaemonAppSource {
    addNotification(notification: Notification): void;
  }
}

declare module "resource:///org/gnome/shell/ui/messageTray.js" {
  export * from "@girs/gnome-shell/ui/messageTray";

  type ShellMessageTray = typeof import("@girs/gnome-shell/ui/messageTray");
  type ShellNotification = InstanceType<ShellMessageTray["Notification"]>;

  export type MessageTrayProto = {
    _updateNotificationTimeout: (timeout: number) => void;
    _updateState: () => void;
    _showNotification: () => void;
    _updateShowingNotification: () => void;
    _hideNotification: (animate: boolean) => void;
    _showNotificationCompleted: () => void;
    _onIdleMonitorBecameActive: () => void;
    _hideNotificationCompleted: () => void;
    _resetNotificationLeftTimeout: () => void;
    _expandBanner: (autoExpanding: boolean) => void;
    _expireNotification: () => void;
    _notificationFocusGrabber: { ungrabFocus: () => void };
    _userActiveWhileNotificationShown: boolean;
    _busy: boolean;
    _notification: ShellNotification | null;
    _notificationRemoved: boolean;
    _notificationExpired: boolean;
    _notificationQueue: ShellNotification[];
    _updatingState: boolean;
    _banner: { opacity: number; disconnectObject: (object: object) => void } | null;
    _bannerBin: import("gi://St").default.Widget & {
      ease: (params: Record<string, unknown>) => void;
    };
    _notificationState: State;
  };

  export type SourceProto = Omit<InstanceType<ShellMessageTray["Source"]>, "notifications"> & {
    notifications: ShellNotification[];
    _onNotificationDestroy: (notification: ShellNotification) => void;
  };
}
