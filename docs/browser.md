# Beyond Browser

A separate app for LG webOS TV. It starts in Reader and uses a local list of 6,242 ad and tracker domains. Version 0.2.0 targets stock LG C1 TVs running webOS 6.x. The TV keeps LG Home and the original Web Browser.

## Protected playback

1. Select **Check protection** on Home to run an offline check. A five-part sample contains two ordinary video segments, one marked ad break, one blocked host and one advertising path. The two ordinary segments should remain.
2. Stay in **Reader** and open a page. When the page publishes supported video links, a **Protected playback** list appears above the text. Pick a source and check the displayed host. Alternatively, enter an HTTPS media address directly.
3. Press **Play video** to connect. For filtered HLS, the shield displays how many segments were skipped in the selected playlist. One ad can span multiple segments. Use Back to stop playback and return to the page.

![Local filter check showing three skipped samples and two retained clips](stream-protection.jpg)

### What each view protects

| View | What the app checks | Limits |
| --- | --- | --- |
| Reader | Page, redirects, links and published video sources. Removes site scripts, embedded frames, dialogs, sponsored links and recognised overlays. | Some promotional text can remain. No players created by scripts or hidden inside frames. |
| Protected HLS | Playlist, variant, initialisation and media requests. Removes paired ad breaks and matches against domain and path rules. Rejects redirects. | Requires a supported, unencrypted, cross-origin accessible video on demand. Unmarked advertising can remain. |
| MP4 and WebM | Checks the initial URL and opens a native player without website code. | Redirects are handled by the platform. The filter cannot edit ads encoded into the file. |
| Site view | Checks the opening address and sandboxes the page. Blocks new windows, alerts and navigation of the outer app. | Websites can load their own ads, overlays and trackers or redirect inside the frame. |

A packaged LG web app cannot apply network filters to every request inside another site's frame. The **Opened** field in Site view shows the requested address, even after in-frame navigation. Avoid entering passwords or payment details. If a site requires its own player or refuses embedding, playback can fail. The app never falls back to a less protected view automatically.

## Try it

On a computer, run these commands from the project root with Node.js 22.13+.

```sh
npm ci --ignore-scripts
npm run preview
```

Open [the local browser](http://127.0.0.1:4173/browser/). The service binds to loopback and uses the same Reader code as the TV. Close it with Ctrl+C. The single-file HTML export offers Check protection, Quick tour, Site view and the direct player. It includes the HLS library locally. Live Reader pages require the TV package or the local server.

On a TV, install just `io.github.kkieren999.beyondbrowser_0.2.0_all.ipk` through [Developer Mode](../README.md#test-on-a-stock-lg-tv). The Reader service is inside that package. The optional BeyondOS 0.2.0 launcher adds **All apps → Beyond Browser**. Either app can be removed separately in Dev Manager.

- Navigate with the directional pad or pointer. Press OK on the address field to start typing. Enter a web address or search terms. Search terms go to DuckDuckGo.
- Select the shield to change views. A failed Reader request never opens Site view automatically. Returning to the browser home screen restores Reader.
- Select **Quick tour → Test the blocklist** to check a test domain locally without making a request.
- The two latest bookmarks appear on Home. The bookmark icon manages up to 50 saved links. Bookmarks persist in local storage. History holds up to 50 addresses in memory and can be cleared from the clock-arrow icon.
- Use Back or Escape to go back. In Site view the embedded page may capture remote keys. Use the Magic Remote pointer to return to the toolbar. Back, Forward, Reload and Bookmark operate on the original address.
- Reader recognises HTTPS links ending in `.mp4`, `.webm` or `.m3u8` in public HTML video, source and anchor tags. The app does not interpret scripts, extract streams from embedded players or handle DRM.

## Implementation

The front end in [browser](../browser) only assigns text through DOM text properties. It never inserts HTML from Reader into the app. The [network adapter](../browser/network.js) validates requested addresses, checks the [local filter](filters.md) and creates the Site view frame. Its sandbox permits scripts only. It omits same-origin access, pop-ups, form submission, dialogs, top-level navigation and fullscreen. The frame requests no referrer. Websites can still track their visitors or redirect within the frame.

The private [Reader service](../browser-service) checks public HTTPS destinations, resolves IPv4 addresses and pins each connection to a validated address with TLS verification enabled. It sends no cookies and loads no page subresources. Limits include three redirects, eight seconds, one MiB of uncompressed HTML or plain text and 180 output blocks. Very long articles can be cut short. Pages needing JavaScript, cookies, compression, newer TLS roots or IPv6 may fail. The element count describes discarded parts of a page, including scripts and dialogs. It does not count network requests.

### HLS request handling

The [source collector](../browser-service/sources.js) keeps up to 12 distinct video links and suppresses ad placements. The [player](../browser/player.js) waits for a play action. The [stream loader](../browser/stream.js) uses the bundled [hls.js light](https://github.com/video-dev/hls.js) build with Media Source Extensions. It selects a single permitted quality, preferring up to 1080p. The TV needs compatible codecs and the host must allow cross-origin reads (CORS). Requests omit credentials and referrers. Each playlist is limited to 1 MiB and each media response to 24 MiB. Browser media requests use the browser's DNS resolver, separately from the Reader service.

[Playlist filtering](../browser/playlist.js) removes segments between paired `EXT-X-CUE-OUT` and `EXT-X-CUE-IN` markers and segments matching the [host and path rules](filters.md). It keeps ordinary discontinuities and adds a discontinuity when rejoining separated clips. An ambiguous cut stops playback. No automatic retry in an unfiltered player occurs. This version excludes live, encrypted, byte-range and separate-audio playlists. A website that stitches indistinguishable ad footage into the programme can still show ads.

## Build plan

| Stage | Status | Acceptance check |
| --- | --- | --- |
| 1. Isolate the TV app | Built | Installable browser and launcher IPKs with separate IDs, no changes to firmware or defaults |
| 2. Filter and contain pages | Built | Block listed addresses before requesting them, strip active Reader content and contain new windows in Site view |
| 3. Filter supported streams | Built | Discover static video links, check streaming requests and verify that both retained clips play around a removed break |
| 4. Validate on a C1 | Next | Confirm the installed webOS version, launch the reader service, test DNS and TLS, remote input, return from a frame, media playback and uninstall |
| 5. Improve compatibility | Planned | Record which sites work in each view, add focused regression tests, review list updates, and measure missed ads and false positives |
| 6. Explore stronger filtering | Research | For sites that require scripts, compare an optional network filter with a companion browser on a user-controlled computer. Test privacy, latency and playback before selecting an approach. DNS cannot remove same-host ads or page overlays. |

### Device check

1. Install the browser only. Open Quick tour and run the local filter test. Confirm a block message and no navigation.
2. Open `example.org` in Reader. Verify readable text. If it fails, record the displayed error and webOS version. Leave certificate checks enabled.
3. Select Site view for a trusted site that allows embedding. Check pointer control and return to the toolbar. A blank frame can indicate the site refused embedding.
4. Run Check protection and confirm three sample segments are removed. Test a public, CORS-enabled HLS VOD stream you control, then a direct MP4 or WebM. Check pause, Back, sound and that audio stops after leaving the player.
5. Restart the app. Confirm Reader is restored, bookmarks survive and history clears after a full app exit. If using BeyondOS, test its shortcut. Remove the browser through Dev Manager when finished.

### Verification so far

The app was exercised in desktop Chromium, including a separate smoke test on Chromium 79. Controlled pages tried script pop-ups, new-window links, alerts and top-level navigation. All four were blocked. A local WebM fixture played in modern Chromium. The HLS playback test used two H.264 clips with a cue-marked insertion, an ad host and an advertising path between them. Only the two content clips were requested. The test checks the decoded second clip as well as the duration. A separate Chromium 79 run also played through a filtered join. These tests used controlled fixtures. The staged Reader also ran under Linux Node 8.12 with simulated TV and network responses. Neither desktop test establishes real TV, streaming site or service compatibility.

The reference platforms come from [LG's web engine table](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine) and [JavaScript service guide](https://webostv.developer.lge.com/develop/guides/js-service-basics). See also [iframe sandbox permissions](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe) and [Brave Shields](https://brave.com/shields/).
