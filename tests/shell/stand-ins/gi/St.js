import GObject from "gi://GObject";
import { Actor } from "./Clutter.js";

export default { Widget: GObject.registerClass(class Widget extends Actor {}) };
