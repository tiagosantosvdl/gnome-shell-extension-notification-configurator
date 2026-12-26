// Actors that keep what is set on them and draw nothing. As in Clutter, setting an animated property directly ends its
// transition; as in GNOME Shell, the first property of an ease() carries the callbacks.
import GLib from "gi://GLib";
import GObject from "gi://GObject";

const flag = (name, initial) => GObject.ParamSpec.boolean(name, null, null, GObject.ParamFlags.READWRITE, initial);

const ANIMATED = { opacity: 255, y: 0, scale_x: 1, scale_y: 1 };

export const Actor = GObject.registerClass({
  Properties: { hover: flag("hover", false), visible: flag("visible", true) },
  Signals: {
    "child-added": { param_types: [GObject.Object.$gtype] },
    "destroy": {},
    "key-release-event": {},
  },
}, class Actor extends GObject.Object {
  _init({ x_align: xAlign = 0, y_align: yAlign = 0, text = "" } = {}) {
    super._init();
    Object.assign(this, { text, style: null, styleCount: 0, height: 50 });
    this.animated = { ...ANIMATED };
    this.children = [];
    this.parent = null;
    this.alignment = [xAlign, yAlign];
    this.transitions = new Set();
  }

  add_child(child) {
    if (child.parent) throw new Error("the actor has a parent already");
    child.parent = this;
    this.children.push(child);
    this.emit("child-added", child);
  }

  remove_child(child) {
    if (child.parent !== this) throw new Error("not a child of this actor");
    this.children.splice(this.children.indexOf(child), 1);
    child.parent = null;
  }

  get_parent() { return this.parent; }
  get_first_child() { return this.children[0] ?? null; }
  get_child_at_index(index) { return this.children[index] ?? null; }
  get_x_align() { return this.alignment[0]; }
  set_x_align(alignment) { this.alignment[0] = alignment; }
  get_y_align() { return this.alignment[1]; }
  set_y_align(alignment) { this.alignment[1] = alignment; }
  set_style(style) {
    this.style = style;
    this.styleCount++;
  }

  show() { this.visible = true; }
  hide() { this.visible = false; }
  add_style_class_name() {}
  add_constraint() {}
  set_pivot_point() {}
  set_x_expand() {}
  contains() { return false; }

  destroy() {
    this.emit("destroy");
    this.parent?.remove_child(this);
  }

  ease({ duration, mode: _mode, onComplete, onStopped, ...values }) {
    const names = Object.keys(values);
    names.forEach((name) => this.remove_transition(name));
    const transition = { names: new Set(names), carrier: names[0], onStopped };
    const finish = () => {
      this.transitions.delete(transition);
      for (const name of transition.names) this.animated[name] = values[name];
      if (!transition.names.has(transition.carrier)) return;
      onStopped?.(true);
      onComplete?.();
    };
    if (!duration) {
      finish();
      return;
    }
    transition.id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, duration, () => {
      finish();
      return GLib.SOURCE_REMOVE;
    });
    this.transitions.add(transition);
  }

  remove_transition(name) {
    for (const transition of [...this.transitions]) {
      if (!transition.names.delete(name)) continue;
      if (transition.names.size === 0) {
        this.transitions.delete(transition);
        GLib.source_remove(transition.id);
      }
      if (transition.carrier === name) transition.onStopped?.(false);
    }
  }

  remove_all_transitions() {
    for (const transition of [...this.transitions]) {
      this.transitions.delete(transition);
      GLib.source_remove(transition.id);
      if (transition.names.has(transition.carrier)) transition.onStopped?.(false);
    }
  }
});

for (const name of Object.keys(ANIMATED)) {
  Object.defineProperty(Actor.prototype, name, {
    get() { return this.animated[name]; },
    set(value) {
      this.remove_transition(name);
      this.animated[name] = value;
    },
  });
}

export default {
  Actor,
  ActorAlign: { FILL: 0, START: 1, CENTER: 2, END: 3 },
  AnimationMode: { LINEAR: 1, EASE_OUT_QUAD: 2, EASE_OUT_BACK: 3 },
  BinLayout: class {},
};
