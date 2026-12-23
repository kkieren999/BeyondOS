// Path rules supplement the host list for ads served by otherwise useful sites.
(function (root) {
  'use strict';

  // Require a recognisable endpoint, not a word appearing anywhere in a URL.
  const endpoints = [
    /\/(?:gampad|pagead)\/(?:ads|adview|conversion|interaction)(?:\/|$)/,
    /\/openrtb2?\/auction(?:\/|$)/,
    /\/api\/(?:v\d+\/)?(?:ads?|ad[-_]?server|ad[-_]?breaks?|vast|vmap)(?:\/|$)/,
    /\/(?:ads?|ad[-_]?server)\/(?:v\d+\/)?(?:request|serve|decision|impression|click|pixel|track|beacon|vast|vmap)(?:\/|\.|$)/,
    /^\/(?:vast|vmap|ad[-_]?server|pop[-_]?under)$/,
    /\/(?:vast|vmap|ad[-_]?tag)(?:[-_]?\d+)?\.(?:xml|php|json|aspx?)$/,
    /\/(?:pop[-_]?under|pop[-_]?ads?|popup[-_]?ads?|adsbygoogle|ima3|vpaid)(?:\.min)?\.(?:js|php)$/,
    /\/(?:pop[-_]?under|pop[-_]?ads?)\/(?:open|redirect|click)(?:\/|$)/,
    /\/(?:tracking|track|beacon)\/(?:pixel|impression|quartile)(?:\.(?:gif|png))?$/,
    /\/ad[-_]?(?:pixel|impression|beacon|tracking|click)(?:\.(?:gif|png|php|js))?$/
  ];

  // A folder named "ads" alone says little about an article or a settings
  // page. Use media-specific markers only on manifests, videos and segments.
  const media = /\.(?:m3u8|mpd|mp4|webm|m4[svaf]|ts|aac|cmfv|cmfa)$/;
  const marker = /^(?:ads?|adverts?|advertisements?|commercials?)$/;
  const creative = /^ad[-_]?(?:break|slot|pod|spot|segment|seg|creative|video|stream|playlist|clip|init|master)s?$/;
  const roll = /^(?:pre|mid|post)[-_]?rolls?(?:[-_]ads?)?$/;

  function adLabel(part) {
    // Allow numeric suffixes such as ad001, ad-1-003 and midroll_2.
    const match = /^([a-z]+(?:[-_][a-z]+)*)\d*(?:[-_.]\d+)*$/.exec(part);
    return !!match && (marker.test(match[1]) || creative.test(match[1]) || roll.test(match[1]));
  }

  function blocked(url) {
    // Caller validates destinations. Never inspect search terms, fragments or
    // signed query values, and never modify bytes in the actual request.
    if (!url || typeof url.pathname !== 'string') return false;
    const path = url.pathname.replace(/%([a-f\d]{2})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))).toLowerCase().replace(/\/+$/, '');
    if (endpoints.some(rule => rule.test(path))) return true;
    if (!media.test(path)) return false;
    return path.replace(media, '').split('/').some(adLabel);
  }

  const rules = Object.freeze({ blocked });
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  else root.StreamRules = rules;
})(typeof window !== 'undefined' ? window : null);
