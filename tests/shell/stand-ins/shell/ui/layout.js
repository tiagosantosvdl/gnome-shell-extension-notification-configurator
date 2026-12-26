export class MonitorConstraint {}

export class Monitor {
  hasFullscreenWindow = false;

  get inFullscreen() { return this.hasFullscreenWindow; }
}
