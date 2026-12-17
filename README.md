# Coral Panel

Turns a spare Debian laptop into an always-on, full-screen home dashboard that you can also control from a Windows PC.

It shows a clock, weather, Spotify, GitHub, a calendar, notes, server status and live stream chat. It also includes a tabbed browser, OBS control and a lock screen. The interface is in English or Turkish: pick one under **Settings > Appearance > Interface language**. It is an [Electron](https://www.electronjs.org/) app with a small Preact-style UI and no front-end build step.

> "Coral" is the laptop's name in this project.

![Home page with a clock, weather, Spotify, GitHub, a calendar and server status](docs/home.png)

![Settings page with the card layout editor](docs/settings.png)

The screenshots use the built-in sample data.

## Contents

- [Quick start](#quick-start)
- [Install on the laptop](#install-on-the-laptop)
- [Control it from Windows](#control-it-from-windows)
- [Connect your accounts](#connect-your-accounts)
- [Where settings are stored](#where-settings-are-stored)
- [How it works](#how-it-works)
- [Server scripts](#server-scripts)
- [Guide for contributors and AI agents](#guide-for-contributors-and-ai-agents)
- [License](#license)

## Quick start

You need [Node.js](https://nodejs.org/) 22 or newer. Demo mode uses sample data and changes no system settings, so it also runs on Windows.

```sh
cd panel
npm ci
npm run demo
```

| Command (run in `panel/`) | What it does |
| --- | --- |
| `npm run demo` | Opens the panel in a window with sample data |
| `npm test` | Runs the unit tests, without opening a window |
| `npm run smoke` | Runs the UI test. It opens a real window and may take focus |
| `npm run build` | Builds the Linux x64 package `dist/coral-panel.tar.gz` |

## Install on the laptop

**Requirements:** Debian 13 with GNOME and GDM, an x64 CPU, and a user account named `coral`. For another user name, change `PANEL_USER` in `panel/linux/install.sh` and the `coral@` login in `panel/windows/remote.ps1`.

1. Run `npm run build` and copy `panel/dist/coral-panel.tar.gz` to the laptop.
2. On the laptop, unpack and install it:

   ```sh
   tar -xzf coral-panel.tar.gz
   sudo bash coral-panel/linux/install.sh
   ```

3. Choose whether to enable automatic login when the script asks, then reboot.

The installer adds a few packages, registers a Coral Panel session and makes it the default for that user. To undo this, run the same script with `--remove`. Your panel settings are kept.

Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Backspace</kbd> to leave the panel and return to the login screen.

**Updating:** if only the panel code (`main/` or `ui/`) changed, replace the files in `~/.local/share/coral-panel/app` and close the panel. It restarts by itself, and `sudo` is not needed. For Electron or `linux/` changes, run the installer again.

### Enable pointer settings

Pointer speed and tap settings are written to the window manager's settings file. The installer sets this up. On an older installation, run `sudo bash linux/pointer.sh` once from the unpacked package.

## Control it from Windows

`Coral Panel.cmd` opens the panel in its own Microsoft Edge window through an SSH tunnel. Closing the window closes the tunnel.

1. Set up key-based SSH access to the laptop and add an entry to `%USERPROFILE%\.ssh\config`:

   ```text
   Host coral
     HostName <laptop-address>
     User coral
     IdentityFile ~/.ssh/<your-key>
   ```

2. Run `ssh coral` once and accept the host key.
3. Double-click `Coral Panel.cmd`.

## Connect your accounts

Everything is optional and is set up in the panel under **Settings**.

| Service | What you need |
| --- | --- |
| Weather | A place name. No account needed (Open-Meteo) |
| GitHub | A read-only personal access token and a list of repositories |
| Spotify | The client ID of your own Spotify developer app |
| Twitch | A channel name for chat. Live status also needs a client ID and secret |
| Kick | A channel name. This uses an undocumented API that may change |
| Calendar | An ICS link |
| OBS | The PC's address and its OBS WebSocket password |

For OBS, enable **Tools > WebSocket Server Settings** and allow TCP port 4455 through the PC's firewall for the local network only. No plugin is needed.

## Where settings are stored

| Path on the laptop | Contents |
| --- | --- |
| `~/.config/coral-panel/config.json` | Layout and preferences |
| `~/.config/coral-panel/secrets.json` | Account tokens, in **plain text**, readable only by the panel's user |
| `~/.config/coral-panel/remote.key` | Key for remote control |
| `~/.local/share/coral-panel/app` | Panel code |
| `/opt/coral-panel` | Electron and session files |

Never commit the `~/.config/coral-panel` files. The remote control server listens only on `127.0.0.1:43880` and requires the key for every API request. The lock screen PIN deters casual use but is not a security boundary.

## How it works

```text
 Laptop screen                          Windows PC
 ui/ (renderer)                         ui/ (in Edge)
      |  Electron IPC                        |  HTTP over SSH tunnel
      +----------------+     +---------------+
                       v     v
                 main/main.js  <---- main/config.js (settings and secrets)
                  |    |    |
                  |    |    +-- main/control.js, device.js   volume, Wi-Fi, power
                  |    +------- main/sources/                GitHub, Spotify, OBS, ...
                  +------------ main/views.js                embedded websites
```

The main process owns all state. It sends changes to the UI, and the UI sends requests back by name through `panel.call(name, ...args)`.

| Path | Purpose |
| --- | --- |
| `panel/main/` | Electron main process |
| `panel/ui/` | Interface, shared by the laptop screen and the remote window |
| `panel/linux/` | Installer and session files for Debian |
| `panel/windows/` | Remote control script for Windows |
| `panel/test/` | Unit test, UI test, performance test and a fake OBS server |
| `panel/scripts/` | Packaging |
| `docs/` | Screenshots for this README |
| `server/` | Optional home server scripts |

## Server scripts

These scripts are separate from the panel. They were written for one specific Docker setup under `/opt/homeserver`, so **read them before running them**. All of them need `sudo`.

| Script | What it does |
| --- | --- |
| `install-immich.sh` | Installs Immich, then **removes the Nextcloud containers**. Nextcloud data volumes are kept |
| `publish-nextcloud.sh` | Publishes Nextcloud through a Cloudflare Tunnel, without opening router ports |
| `remove-services.sh` | Removes RustDesk, Chromium, Uptime Kuma and Cockpit, and archives their data |

**Permanent deletion:** `install-immich.sh --delete-nextcloud-data` and `remove-services.sh --delete-data` erase the kept data after asking for confirmation.

Two values depend on your network:

```sh
sudo HOME_NETWORK=192.168.1.0/24 bash server/install-immich.sh
sudo DOMAIN=cloud.example.com bash server/publish-nextcloud.sh
```

`HOME_NETWORK` is the home network allowed to reach Immich. `DOMAIN` is your own domain. The second script only prepares the tunnel. Run it again with `--open` to go online, `--close` to stop or `--status` to see the status.

## Guide for contributors and AI agents

**Where to make a change**

| Task | Start here |
| --- | --- |
| Add or change a setting | `DEFAULTS` and `clean()` in `panel/main/config.js`, then `panel/ui/settings.js` |
| Add a card option | `panel/ui/options.mjs`, used by both the main process and the UI |
| Add a card type | `CARD_TYPES` in `panel/main/config.js`, then `panel/ui/cards.js` and `options.mjs` |
| Add a data source | `panel/main/sources/`, then `pollers` in `panel/main/main.js` |
| Add an action the UI can call | `calls` in `panel/main/main.js` |
| Change a system control | `LinuxControl` **and** `FakeControl` in `panel/main/control.js` |
| Change the sample data | `panel/main/demo.js` |
| Add or change interface text | Wrap it in `t()` (from `panel/ui/lib.js` or `panel/main/i18n.js`) and add the Turkish text to `panel/ui/i18n.mjs` |

**Rules**

- Validate every value that comes from the UI or a config file in the main process.
- Run system commands with an argument list, never through a shell string.
- Never send secret values to the UI. It only learns whether an account is linked.
- If an action must not be available remotely, add it to `LOCAL_ONLY` in `panel/main/main.js`.
- Write interface text, comments and messages in English. Every text a user can see goes through `t()`, with `{name}` placeholders instead of joined fragments.
- Keep shell scripts on LF line endings. `.gitattributes` enforces this.
- Do not commit tokens, addresses, host names or personal data. Use `example.com` in samples.

**Before you finish:** run `npm test` in `panel/`. Run `npm run smoke` after UI changes, but only where opening a window is acceptable.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). You may use, copy, change and share this project for any noncommercial purpose, such as personal use, study, hobby projects, or use by a school or charity. You may not sell it or use it for commercial purposes. If you share it, include the license or its link.

The dependencies installed by `npm ci`, such as Electron and the Inter font, keep their own licenses.
