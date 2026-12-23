# Domain filtering

Beyond Browser checks a parsed URL's hostname against a local list of known
ad and analytics hosts. A rule for `doubleclick.net` covers that host and
`ads.doubleclick.net`. It does not match `notdoubleclick.net` or text in a
query string. A rule for `pixel.facebook.com` leaves `facebook.com` alone.

The shared [path rules](../browser/stream-rules.js) also recognise ad endpoints,
tracking pixels, pop-under scripts, VAST and VMAP requests, and marked
advertising segments on otherwise useful hosts. Matching uses the path.
Signed query parameters, search terms and fragments remain untouched.
For example, `/ads/clip.ts` is filtered and `/adventure/clip.ts` is allowed.

Only requests that pass through these checks are filtered. Reader and
protected HLS use both checks. Site view can only check the initial address.
Blocking cannot separate an unmarked ad encoded into an ordinary video.
The TV never downloads rules or sends browsing data to the list providers.

## Updating the snapshot

The snapshot was retrieved on 23 December 2026 from [AdAway](https://github.com/AdAway/adaway.github.io/blob/master/hosts.txt)
and [Peter Lowe](https://pgl.yoyo.org/adservers/). Both providers and the
changes to their data are detailed in [the bundled notices](../browser/filters-LICENSE.txt).

To refresh the data, download those two hosts files from the **Source** URLs
in the notices, save them outside the repository, and check their headers
and redistribution terms. Run from the repository root with Node.js 22+.

```sh
node scripts/compile-filters.cjs ../adaway.txt ../lowe.txt
git diff -- browser/filter.js
node --test tests/filter.test.js
```

Review the diff before distributing a build. Check particularly for public
suffixes, common hosting domains and false positives on your favourite sites.
Update the snapshot date and notices as necessary. Rebuild the browser IPK
and offline preview to include the new list. No live filter service is needed.
