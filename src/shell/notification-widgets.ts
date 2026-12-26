import type Clutter from "gi://Clutter";
import type St from "gi://St";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import type { EffectiveConfiguration } from "../utils/settings.js";
import { colorStyle, textStyle } from "./styles.js";

/** The parts of a banner (GNOME Shell js/ui/messageList.js Message), by their place in it. */
type BannerWidgets = {
  header: St.Widget | null;
  icon: St.Widget | null;
  headerContent: St.Widget | null;
  source: St.Widget | null;
  time: St.Widget | null;
  title: St.Widget | null;
  body: St.Widget | null;
};

export function getBannerBin() {
  return (Main.messageTray as unknown as { _bannerBin: St.Widget })._bannerBin;
}

function childAt(actor: Clutter.Actor | null, index: number) {
  return (actor?.get_child_at_index(index) ?? null) as St.Widget | null;
}

function findWidgets(banner: St.Widget): BannerWidgets {
  const content = childAt(banner, 0);
  const header = childAt(content, 0);
  const headerContent = childAt(header, 1);
  const text = childAt(childAt(content, 1), 1);
  return {
    header,
    icon: childAt(header, 0),
    headerContent,
    source: childAt(headerContent, 0),
    time: childAt(headerContent, 1),
    title: childAt(text, 0),
    body: childAt(text, 1),
  };
}

/** Leaves only the buttons of the first row, and puts them at the end of the row below it. */
function hideTitleRow({ header, icon, headerContent }: BannerWidgets) {
  const content = header?.get_parent();
  if (!header || !content) return;
  icon?.hide();
  headerContent?.hide();
  header.set_x_expand(false);
  content.remove_child(header);
  const nextRow = childAt(content, 0);
  nextRow?.set_style("margin-top: 2px !important");
  nextRow?.add_child(header);
}

export function styleBanner(banner: St.Widget, configuration: EffectiveConfiguration) {
  const { margins, theme } = configuration;
  const widgets = findWidgets(banner);
  const styles: string[] = [];
  if (margins) {
    styles.push(
      `margin-top: ${margins.top}px;`,
      `margin-bottom: ${margins.bottom}px;`,
      `margin-left: ${margins.left}px;`,
      `margin-right: ${margins.right}px;`,
    );
  }
  if (theme) {
    styles.push(colorStyle("background", theme.backgroundColor));
    widgets.source?.set_style(textStyle(theme.appNameColor, theme.appNameFontSize));
    widgets.time?.set_style(textStyle(theme.timeColor, theme.timeFontSize));
    widgets.title?.set_style(textStyle(theme.titleColor, theme.titleFontSize));
    widgets.body?.set_style(textStyle(theme.bodyColor, theme.bodyFontSize));
  }
  if (styles.length > 0) banner.set_style(styles.join(" "));
  if (configuration.hideAppTitleRow) hideTitleRow(widgets);
}
