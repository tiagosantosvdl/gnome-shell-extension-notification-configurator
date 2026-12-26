import type Gio from "gi://Gio?version=2.0";

import type { NotificationTheme } from "./constants.js";
import { DEFAULT_THEME } from "./constants.js";
import { compileMatcher, type NotificationText } from "./matching.js";
import type {
  Margins,
  NotificationAction,
  Position,
  VerticalPosition,
} from "./normalize.js";
import {
  normalizeAction,
  normalizeBoolean,
  normalizeInteger,
  normalizeMargins,
  normalizeNumber,
  normalizePosition,
  normalizeString,
  normalizeTheme,
  normalizeVerticalPosition,
} from "./normalize.js";

export const NOTIFICATIONS_PER_SOURCE_DEFAULT = 10;

export type {
  Margins,
  NotificationAction,
  Position,
  VerticalPosition,
} from "./normalize.js";

export type Matcher = {
  title: string;
  body: string;
  appName: string;
};

export type Configuration = {
  enabled: boolean;
  notificationCenter: {
    disableGrouping: boolean;
    maximumPerSource: number;
  };
  rateLimiting: {
    enabled: boolean;
    notificationThreshold: number;
    action: NotificationAction;
  };
  timeout: {
    enabled: boolean;
    notificationTimeout: number;
    ignoreIdle: boolean;
  };
  urgency: {
    alwaysNormalUrgency: boolean;
  };
  display: {
    enableFullscreen: boolean;
    notificationPosition: Position;
    verticalPosition: VerticalPosition;
    hideAppTitleRow: boolean;
  };
  colors: {
    enabled: boolean;
    theme: NotificationTheme;
  };
  margins: {
    enabled: boolean;
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  windowAttention: {
    activateInstead: boolean;
  };
};

export type PatternOverrides = {
  notificationCenter: boolean;
  rateLimiting: boolean;
  timeout: boolean;
  urgency: boolean;
  display: boolean;
  colors: boolean;
  margins: boolean;
  windowAttention: boolean;
};

export type PatternConfigurationPrefs = {
  shortName: string;
  matcher: Matcher;
  overrides: PatternOverrides;
  filtering: {
    enabled: boolean;
    action: NotificationAction;
  };
};

export type GlobalConfiguration = Configuration;
export type PatternConfiguration = Configuration & PatternConfigurationPrefs;

/** What applies to one notification: the first matching pattern that overrides a section, else the global one. */
export type EffectiveConfiguration = Pick<
  Configuration,
  "notificationCenter" | "rateLimiting" | "timeout" | "urgency" | "windowAttention"
> & {
  filter: NotificationAction | null;
  position: Position;
  verticalPosition: VerticalPosition;
  hideAppTitleRow: boolean;
  theme: NotificationTheme | null;
  margins: Margins | null;
};

type CompiledPattern = {
  configuration: PatternConfiguration;
  matches: (text: NotificationText) => boolean;
};

export class SettingsManager {
  private settingSignals: number[] = [];
  private listeners: (() => void)[] = [];
  private stored = "";
  private globalConfiguration = SettingsManager.defaultGlobalConfiguration();
  private patterns: CompiledPattern[] = [];

  constructor(private settings: Gio.Settings) {
    this.load();
    for (const key of ["global", "patterns"]) {
      this.settingSignals.push(
        settings.connect(`changed::${key}`, () => {
          // "dconf update" reports every key as changed, also when none is
          if (!this.load()) return;
          for (const listener of this.listeners) listener();
        }),
      );
    }
  }

  static defaultGlobalConfiguration(): GlobalConfiguration {
    return {
      enabled: true,
      notificationCenter: {
        disableGrouping: false,
        maximumPerSource: NOTIFICATIONS_PER_SOURCE_DEFAULT,
      },
      rateLimiting: {
        enabled: true,
        notificationThreshold: 5000,
        action: "close",
      },
      timeout: {
        enabled: true,
        notificationTimeout: 4000,
        ignoreIdle: true,
      },
      urgency: {
        alwaysNormalUrgency: false,
      },
      display: {
        enableFullscreen: false,
        notificationPosition: "center",
        verticalPosition: "top",
        hideAppTitleRow: false,
      },
      colors: {
        enabled: true,
        theme: {
          ...DEFAULT_THEME,
        },
      },
      margins: {
        enabled: false,
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
      },
      windowAttention: {
        activateInstead: false,
      },
    };
  }

  static defaultPatternConfiguration(
    matcher: Matcher = { title: "", body: "", appName: "" },
  ): PatternConfiguration {
    return {
      enabled: true,
      shortName: "",
      matcher,
      overrides: {
        notificationCenter: false,
        rateLimiting: false,
        timeout: false,
        urgency: false,
        display: false,
        colors: false,
        margins: false,
        windowAttention: false,
      },
      filtering: { enabled: false, action: "hide" },
      notificationCenter: {
        disableGrouping: false,
        maximumPerSource: NOTIFICATIONS_PER_SOURCE_DEFAULT,
      },
      rateLimiting: {
        enabled: false,
        notificationThreshold: 5000,
        action: "close",
      },
      timeout: {
        enabled: false,
        notificationTimeout: 4000,
        ignoreIdle: true,
      },
      urgency: { alwaysNormalUrgency: false },
      display: {
        enableFullscreen: false,
        notificationPosition: "center",
        verticalPosition: "top",
        hideAppTitleRow: false,
      },
      colors: { enabled: false, theme: { ...DEFAULT_THEME } },
      margins: { enabled: false, top: 0, bottom: 0, left: 0, right: 0 },
      windowAttention: { activateInstead: false },
    };
  }

  dispose() {
    for (const signal of this.settingSignals) this.settings.disconnect(signal);
    this.settingSignals = [];
    this.listeners = [];
  }

  onChanged(listener: () => void) {
    this.listeners.push(listener);
  }

  /** The position of notifications without a pattern, or null while the extension is switched off. */
  get display() {
    return this.globalConfiguration.enabled ? this.globalConfiguration.display : null;
  }

  /** The configuration for a notification or window, or null while the extension is switched off. */
  configurationFor(text: NotificationText): EffectiveConfiguration | null {
    const global = this.globalConfiguration;
    if (!global.enabled) return null;
    const patterns: PatternConfiguration[] = [];
    for (const { configuration, matches } of this.patterns) {
      if (matches(text)) patterns.push(configuration);
    }
    const section = (key: keyof PatternOverrides) =>
      patterns.find((pattern) => pattern.overrides[key]) ?? global;

    const styles = patterns.find((pattern) => pattern.overrides.colors && pattern.colors.enabled) ?? global;
    const spacing = patterns.find((pattern) => pattern.overrides.margins && pattern.margins.enabled) ?? global;
    const appearance = patterns.find((pattern) => pattern.overrides.colors || pattern.overrides.margins) ?? global;
    const { display } = section("display");
    return {
      filter: patterns.find((pattern) => pattern.filtering.enabled)?.filtering.action ?? null,
      notificationCenter: section("notificationCenter").notificationCenter,
      rateLimiting: section("rateLimiting").rateLimiting,
      timeout: section("timeout").timeout,
      urgency: section("urgency").urgency,
      windowAttention: section("windowAttention").windowAttention,
      position: display.notificationPosition,
      verticalPosition: display.verticalPosition,
      hideAppTitleRow: appearance.display.hideAppTitleRow,
      theme: styles.colors.enabled ? styles.colors.theme : null,
      margins: spacing.margins.enabled ? spacing.margins : null,
    };
  }

  /** Reads the settings; false when they are the ones already in use. */
  private load(): boolean {
    const global = this.settings.get_string("global");
    const patterns = this.settings.get_string("patterns");
    const stored = JSON.stringify([global, patterns]);
    if (stored === this.stored) return false;
    this.stored = stored;
    this.globalConfiguration = SettingsManager.parseGlobalConfiguration(global);
    this.patterns = SettingsManager.parsePatternConfigurations(patterns)
      .filter((pattern) => pattern.enabled)
      .map((configuration) => ({ configuration, matches: compileMatcher(configuration.matcher) }));
    return true;
  }

  static parseGlobalConfiguration(value: string): GlobalConfiguration {
    try {
      const parsed = JSON.parse(value) as Partial<GlobalConfiguration>;
      return SettingsManager.normalizeConfiguration(
        parsed,
        SettingsManager.defaultGlobalConfiguration(),
      );
    } catch {
      return SettingsManager.defaultGlobalConfiguration();
    }
  }

  static parsePatternConfigurations(value: string): PatternConfiguration[] {
    try {
      const parsed: unknown = JSON.parse(value);
      if (!Array.isArray(parsed)) {
        return [];
      }
      const patterns: PatternConfiguration[] = [];
      for (const candidate of parsed) {
        patterns.push(SettingsManager.normalizePattern(candidate));
      }
      return patterns;
    } catch {
      return [];
    }
  }

  static normalizePattern(candidate: unknown): PatternConfiguration {
    const object = (candidate ?? {}) as Partial<PatternConfiguration>;
    return {
      ...SettingsManager.normalizeConfiguration(
        object,
        SettingsManager.defaultPatternConfiguration(),
      ),
      shortName: normalizeString(object.shortName, ""),
      matcher: {
        title: normalizeString(object.matcher?.title, ""),
        body: normalizeString(object.matcher?.body, ""),
        appName: normalizeString(object.matcher?.appName, ""),
      },
      overrides: {
        notificationCenter: normalizeBoolean(
          object.overrides?.notificationCenter,
          false,
        ),
        rateLimiting: normalizeBoolean(object.overrides?.rateLimiting, false),
        timeout: normalizeBoolean(object.overrides?.timeout, false),
        urgency: normalizeBoolean(object.overrides?.urgency, false),
        display: normalizeBoolean(object.overrides?.display, false),
        colors: normalizeBoolean(object.overrides?.colors, false),
        margins: normalizeBoolean(object.overrides?.margins, false),
        windowAttention: normalizeBoolean(
          object.overrides?.windowAttention,
          false,
        ),
      },
      filtering: {
        enabled: normalizeBoolean(object.filtering?.enabled, false),
        action: normalizeAction(object.filtering?.action),
      },
    };
  }

  private static normalizeConfiguration(
    candidate: Partial<Configuration>,
    defaults: Configuration,
  ): Configuration {
    return {
      enabled: normalizeBoolean(candidate.enabled, defaults.enabled),
      notificationCenter: {
        disableGrouping: normalizeBoolean(
          candidate.notificationCenter?.disableGrouping,
          defaults.notificationCenter.disableGrouping,
        ),
        maximumPerSource: normalizeInteger(
          candidate.notificationCenter?.maximumPerSource,
          defaults.notificationCenter.maximumPerSource,
        ),
      },
      rateLimiting: {
        enabled: normalizeBoolean(
          candidate.rateLimiting?.enabled,
          defaults.rateLimiting.enabled,
        ),
        notificationThreshold: normalizeNumber(
          candidate.rateLimiting?.notificationThreshold,
          defaults.rateLimiting.notificationThreshold,
        ),
        action: normalizeAction(
          candidate.rateLimiting?.action,
          defaults.rateLimiting.action,
        ),
      },
      timeout: {
        enabled: normalizeBoolean(
          candidate.timeout?.enabled,
          defaults.timeout.enabled,
        ),
        notificationTimeout: normalizeNumber(
          candidate.timeout?.notificationTimeout,
          defaults.timeout.notificationTimeout,
        ),
        ignoreIdle: normalizeBoolean(
          candidate.timeout?.ignoreIdle,
          defaults.timeout.ignoreIdle,
        ),
      },
      urgency: {
        alwaysNormalUrgency: normalizeBoolean(
          candidate.urgency?.alwaysNormalUrgency,
          defaults.urgency.alwaysNormalUrgency,
        ),
      },
      display: {
        enableFullscreen: normalizeBoolean(
          candidate.display?.enableFullscreen,
          defaults.display.enableFullscreen,
        ),
        notificationPosition: normalizePosition(
          candidate.display?.notificationPosition,
        ),
        verticalPosition: normalizeVerticalPosition(
          candidate.display?.verticalPosition,
        ),
        hideAppTitleRow: normalizeBoolean(
          candidate.display?.hideAppTitleRow,
          defaults.display.hideAppTitleRow,
        ),
      },
      colors: {
        enabled: normalizeBoolean(
          candidate.colors?.enabled,
          defaults.colors.enabled,
        ),
        theme: normalizeTheme(candidate.colors?.theme),
      },
      margins: {
        enabled: normalizeBoolean(
          candidate.margins?.enabled,
          defaults.margins.enabled,
        ),
        ...normalizeMargins(candidate.margins),
      },
      windowAttention: {
        activateInstead: normalizeBoolean(
          candidate.windowAttention?.activateInstead,
          defaults.windowAttention.activateInstead,
        ),
      },
    };
  }
}
