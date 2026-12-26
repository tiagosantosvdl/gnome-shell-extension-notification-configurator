# Notification Configurator (modified version)

[![GNOME 46–51](https://img.shields.io/badge/GNOME-46--51-blue.svg)](metadata.json)
[![License: GPL v3 or later](https://img.shields.io/badge/License-GPLv3%2B-blue.svg)](LICENSE)

A modified version of [Notification Configurator](https://github.com/ExposedCat/gnome-notification-configurator), a GNOME
Shell extension that sets the place, filters, duration and look of notifications.

![Notification Configurator](assets/preview.png)

This repository is a published copy. It takes no issues or contributions.

## What is different

- Rate limiting drops only real duplicates: the same application, title and text. Critical notifications always arrive.
- Filtered and dropped notifications are closed properly: the program is told, and they do not return at the next login.
- Banners at the bottom or in the center play their sound, count as read and open when they are critical.
- The timeout and idle settings of a pattern work, and a pattern for one setting does not block later ones for others.
- A pattern without expressions matches nothing.
- An import shows which patterns hide or close notifications.
- An update that arrives while a banner closes brings the banner back.

## Installation

Download the package and `SHA256SUMS` from the
[latest release](https://github.com/tiagosantosvdl/gnome-shell-extension-notification-configurator/releases/latest), and check it with
`sha256sum --check --ignore-missing SHA256SUMS`.

- **Debian and Ubuntu:** `sudo apt install ./gnome-shell-extension-notification-configurator-tiagosantosvdl_<version>_all.deb`
- **Other distributions:** run
  `gnome-extensions install gnome-shell-extension-notification-configurator-tiagosantosvdl_<version>.zip`

This version uses the settings of the original Notification Configurator, so disable the original first. Log out and back in, then run:

```sh
gnome-extensions disable notification-configurator@exposedcat
gnome-extensions enable notification-configurator@tiagosantosvdl.github.io
```

## Use

```sh
gnome-extensions prefs notification-configurator@tiagosantosvdl.github.io
```

The settings apply to all notifications. Patterns change them for the notifications whose application, title or text
matches a regular expression; upper and lower case are the same. You can export and import the settings and send a test
notification.

- "Disable Stacking" has no effect on applications that use GNOME's own (GTK) notification service.
- The settings do not apply while the screen is locked, because GNOME Shell stops the extension there.

Messages are in the journal:

```sh
journalctl --user --boot --grep '[Nn]otification'
```

## Build from source

On Debian and Ubuntu:

```sh
sudo apt install git gettext libglib2.0-bin make python3 dpkg-dev nodejs npm
git clone https://github.com/tiagosantosvdl/gnome-shell-extension-notification-configurator.git
cd gnome-shell-extension-notification-configurator
npm ci --ignore-scripts
make release
```

The packages are written to `dist/`. `make install` installs the extension for your user only.

## Credits and license

Notification Configurator, its translations and its artwork are by
[ExposedCat and contributors](https://github.com/ExposedCat/gnome-notification-configurator).

Licensed under [GPL-3.0-or-later](LICENSE). [NOTICE](NOTICE) lists the authors, the changes and the licenses of the parts.
