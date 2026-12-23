# BeyondOS

A quiet, remote-friendly launcher for LG webOS TVs. Pin up to six apps, name your inputs and open a shortcut without scrolling past recommendations.

![BeyondOS with an alpine wallpaper, six favourites and five input shortcuts](docs/home.jpg)

**0.2.1 · LG C1 compatibility build** for the 2021 LG C1 and webOS 6.x. BeyondOS opens as a regular app alongside LG Home. The Home button, startup behaviour, installed apps and system settings stay intact. No root, cloud service or telemetry.

## Beyond Browser

[Beyond Browser 0.2.0](docs/browser.md) adds protected playback. Reader finds video links published in the page and removes site scripts and many overlays. The player filters marked ad breaks and known advertising URLs in supported HLS videos. Select **Check protection** on Home to test it locally. Interactive sites can still show ads inside Site view. Install the browser on its own or open it through **All apps → Beyond Browser** in this launcher.

![Beyond Browser home screen](docs/browser.jpg)

See the [browser plan, protection limits and device checks](docs/browser.md#build-plan). After installing dependencies, use `npm run preview` and visit [127.0.0.1:4173/browser/](http://127.0.0.1:4173/browser/) for the live Reader service.

## Try it on a computer

Download the source, extract it and open [app/index.html](app/index.html) in a browser. For a stable local origin with saved preferences, run `npm run preview` and open [127.0.0.1:4173](http://127.0.0.1:4173). The preview server needs Node.js 22+ and uses no external packages.

| Action | Remote | Computer |
| --- | --- | --- |
| Move | Directional pad or Magic Remote pointer | Arrows or mouse |
| Choose | OK | Enter or click |
| Go back | Back | Escape |
| Edit favourites | Up from the top row, then OK | Click Edit |
| Open toolbar | Up twice from favourites | Click Search, All apps or Settings |

- **Edit** moves, replaces and unpins favourites. Changes save locally as you make them.
- **All apps** shows known shortcuts. Add another installed app using its webOS app ID. Remove custom shortcuts in Settings.
- **Search** filters app and input names. It does not search streaming content.
- **Settings** cycles the clock format, wallpaper and idle timeout. Input names only change within BeyondOS.
- **Idle screen** goes black after two minutes by default while the launcher is visible. A key press wakes it. LG's own panel protection remains enabled if already active.

The browser shows a preview message when you select an app or source. Launch requests require a TV. Browser and TV preferences stay separate.

## Build

With Node.js 22.13 or newer and npm, from the repository root run

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run export
```

Build outputs are in `dist/`.

| App | TV package | Computer preview |
| --- | --- | --- |
| BeyondOS | `io.github.kkieren999.beyondos_0.2.1_all.ipk` | `BeyondOS-preview.html` |
| Beyond Browser | `io.github.kkieren999.beyondbrowser_0.2.0_all.ipk` | `Beyond-Browser-preview.html` |

The launcher has no Node runtime dependencies. The 0.2.1 IPK embeds its stylesheet, scripts, wallpaper, font and app artwork into its entry-point HTML, with a startup diagnostic if initialisation fails. The browser package remains at 0.2.0. The browser IPK includes a bundled JavaScript service. Live Reader pages require the TV app or `npm run preview`.

## Test on a stock LG TV

1. Connect the TV and computer to the same trusted network. Install LG's **Developer Mode** app on the TV, sign in with an LG developer account, turn on **Dev Mode Status**, then let it reboot. See [LG's setup guide](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app).
2. Reopen Developer Mode, enable **Key Server** and pair the TV from [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) on your computer. Enter the TV's IP and passphrase locally. Keep those details out of bug reports.
3. In Dev Manager, open **Apps → Install**, select the desired IPK and launch it. Install both packages to test the launcher shortcut. For BeyondOS, test a known installed app, then an HDMI input. Press Home to return to LG Home.
4. To uninstall, remove **BeyondOS** or **Beyond Browser** in Dev Manager. No system rollback is needed. Extend your Developer Mode session before it expires to keep development apps. Disabling Developer Mode can remove **all** apps installed through it.

This setup is for unmodified TVs. No firmware change is needed. Developers with LG's CLI can also package the app using `ares-package --no-minify -o dist app` with an existing output directory.

## Test status and limitations

The extracted 0.2.1 IPK entry point was rendered as an isolated local file in desktop Chromium 79 at 1280×720, 1920×1080 and 3840×2160, with no separate asset requests. Directional key names and numeric remote key codes, app and input shortcuts with a mocked bridge, the app list and Settings were checked. Automated tests cover directional navigation, editing, storage, idle wake, package contents and simulated TV responses. The IPK was inspected with LG's CLI. **Physical TV testing is still pending.** The Magic Remote, on-screen keyboard, HDMI switching, per-app launch permissions and behaviour after standby need verification on a C1.

The launcher uses [Application Manager](https://webostv.developer.lge.com/develop/references/application-manager) to check individual IDs with `getAppLoadStatus` and request launches with `launch`. The shortcut catalogue is curated, not a full installed-app scan. IDs and permissions vary by firmware and region. A missing or blocked shortcut does not change the TV. If a check fails, the app remains selectable.

To run the browser checks after installing dependencies

```sh
npx playwright install chromium
npm run test:browser
```

Set `CHROMIUM_PATH` to use an existing Chromium binary. For a device report, include the model, software version, webOS version, steps and observed result. Omit serial numbers, network identifiers and credentials.

## Source

- [app/model.js](app/model.js) contains the catalogue, saved preference rules and directional focus logic.
- [app/app.js](app/app.js) handles the interface, remote events and local preferences.
- [app/tv.js](app/tv.js) isolates webOS calls from the interface.
- [scripts/](scripts/) contains the local preview, HTML export and IPK packaging tools.

[Shortcut artwork and credits](docs/brands.md) · [Inter licence](app/assets/inter-LICENSE.txt) · [Lucide licence](app/assets/lucide-LICENSE.txt). The alpine wallpaper was generated for BeyondOS. BeyondOS is an independent project with no affiliation to LG or the streaming services.

