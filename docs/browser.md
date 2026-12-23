# Beyond Browser

A separate app for LG webOS TV. It starts in Reader and uses a local list of 6,242 ad and tracker domains. The first release targets stock LG C1 TVs running webOS 6.x. The TV keeps LG Home and the original Web Browser.

![Beyond Browser start page with address bar, Reader, bookmarks and history](browser.jpg)

## What each view protects

| | Reader | Site view | Direct video |
| --- | --- | --- | --- |
| Open it | Enter a website or search from Home | Select the shield and choose Site view | Enter a direct HTTPS address ending in .mp4 or .webm and press Play |
| What runs | Local text and link renderer | Website scripts in a sandboxed frame | The TV's media player |
| Domain checks | Opening address, each redirect and extracted links | Opening address only | Opening address only |
| Pop-ups | No site scripts, frames or dialogs | Browser windows, alerts and top-level navigation denied | No webpage runs |
| Ads that can remain | Promotional text that resembles normal content | In-page ads, overlays and video ads | Ads included in the file |
| Main limitations | No web players or interactive forms | Some sites refuse embedding, require storage or need capabilities the sandbox denies | Device codec support, host restrictions and media redirects |

Brave controls its own browser engine. A packaged LG web app cannot apply its own rules to all requests made inside another site's frame. Site view cannot guarantee an ad-free movie, remove overlays, inspect in-frame navigation or tell whether a player actually worked. Its toolbar labels the original address **Opened**. Treat the frame as untrusted. Avoid signing in, making payments or entering sensitive details.

## Try it

On a computer, run these commands from the project root with Node.js 22.13+.

```sh
npm ci --ignore-scripts
npm run preview
```

Open [the local browser](http://127.0.0.1:4173/browser/). The service binds to loopback and uses the same Reader code as the TV. Close it with Ctrl+C. The single-file HTML export offers the home screen, Quick tour, domain check, Site view and direct player. Live Reader pages require the TV package or the local server.

On a TV, install just `io.github.kkieren999.beyondbrowser_0.1.0_all.ipk` through [Developer Mode](../README.md#test-on-a-stock-lg-tv). The Reader service is inside that package. The optional BeyondOS 0.2.0 launcher adds **All apps → Beyond Browser**. Either app can be removed separately in Dev Manager.

- Navigate with the directional pad or pointer. Press OK on the address field to start typing. Enter a web address or search terms. Search terms go to DuckDuckGo.
- Select the shield to change views. A failed Reader request never opens Site view automatically. Returning to the browser home screen restores Reader.
- Select **Quick tour → Test the blocklist** to check a test domain locally without making a request.
- The two latest bookmarks appear on Home. The bookmark icon manages up to 50 saved links. Bookmarks persist in local storage. History holds up to 50 addresses in memory and can be cleared from the clock-arrow icon.
- Use Back or Escape to go back. In Site view the embedded page may capture remote keys. Use the Magic Remote pointer to return to the toolbar. Back, Forward, Reload and Bookmark operate on the original address.
- A direct video link opens a confirmation screen. Press Play to connect. Media requests follow the platform player's rules. The app does not extract streams from web players or handle DRM.

## Implementation

The front end in [browser](../browser) only assigns text through DOM text properties. It never inserts HTML from Reader into the app. The [network adapter](../browser/network.js) validates requested addresses, checks the [local filter](filters.md) and creates the Site view frame. Its sandbox permits scripts only. It omits same-origin access, pop-ups, form submission, dialogs, top-level navigation and fullscreen. The frame requests no referrer. Websites can still track their visitors or redirect within the frame.

The private [Reader service](../browser-service) checks public HTTPS destinations, resolves IPv4 addresses and pins each connection to a validated address with TLS verification enabled. It sends no cookies and loads no page subresources. Limits include three redirects, eight seconds, one MiB of uncompressed HTML or plain text and 180 output blocks. Very long articles can be cut short. Pages needing JavaScript, cookies, compression, newer TLS roots or IPv6 may fail. The element count describes discarded parts of a page, including scripts and dialogs. It does not count network requests.

## Build plan

| Stage | Status | Acceptance check |
| --- | --- | --- |
| 1. Isolate the TV app | Built | Installable browser and launcher IPKs with separate IDs, no changes to firmware or defaults |
| 2. Filter and contain pages | Built | Block listed addresses before requesting them, strip active Reader content and contain new windows in Site view |
| 3. Validate on a C1 | Next | Confirm the installed webOS version, launch the reader service, test DNS and TLS, remote input, return from a frame, media playback and uninstall |
| 4. Improve compatibility | Planned | Record which sites work in each view, add focused regression tests, review list updates, and measure missed ads and false positives |
| 5. Explore stronger filtering | Research | For sites that require scripts, compare an optional network filter with a companion browser on a user-controlled computer. Test privacy, latency and playback before selecting an approach. DNS cannot remove same-host ads or page overlays. |

### Device check

1. Install the browser only. Open Quick tour and run the local filter test. Confirm a block message and no navigation.
2. Open `example.org` in Reader. Verify readable text. If it fails, record the displayed error and webOS version. Leave certificate checks enabled.
3. Select Site view for a trusted site that allows embedding. Check pointer control and return to the toolbar. A blank frame can indicate the site refused embedding.
4. Play a direct MP4 or WebM file you control. Check pause, Back, sound and that audio stops after leaving the player.
5. Restart the app. Confirm Reader is restored, bookmarks survive and history clears after a full app exit. If using BeyondOS, test its shortcut. Remove the browser through Dev Manager when finished.

### Verification so far

The app was exercised in desktop Chromium, including a separate smoke test on Chromium 79. Controlled pages tried script pop-ups, new-window links, alerts and top-level navigation. All four were blocked. A local WebM fixture played in the modern Chromium test. The staged Reader also ran under Linux Node 8.12 with simulated TV and network responses. Neither desktop test establishes real TV, streaming site or service compatibility.

The reference platforms come from [LG's web engine table](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine) and [JavaScript service guide](https://webostv.developer.lge.com/develop/guides/js-service-basics). See also [iframe sandbox permissions](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe) and [Brave Shields](https://brave.com/shields/).
