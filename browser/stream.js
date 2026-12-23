// HLS runs in the trusted player. No page scripts or native-HLS fallback.
// This loader owns every request, including variants, init fragments and media.
(function (root) {
  'use strict';
  const MB = 1024 * 1024;

  function isContent(url) {
    try {
      root.BeyondNetwork.address(url, false);
      return true;
    } catch (error) {
      if (error.adBlocked) return false;
      throw error;
    }
  }

  function inspect(text, url) {
    if (/^#EXT-X-(?:SESSION-KEY|KEY|CONTENT-STEERING|DEFINE|PART|PRELOAD-HINT|SKIP|RENDITION-REPORT|I-FRAMES-ONLY|BYTERANGE)[:\s]/mi.test(text) ||
        /^#EXT-X-MAP:.*BYTERANGE=/mi.test(text)) {
      throw new Error('This playlist uses encryption or an unsupported streaming feature.');
    }
    const master = /^#EXT-X-STREAM-INF:/m.test(text);
    if (master && /^#EXTINF:/m.test(text)) throw new Error('Mixed playlist types.');
    if (!master && !/^#EXT-X-ENDLIST\s*$/m.test(text)) {
      throw new Error('Live streams are not supported in protected playback.');
    }
    if (/^#EXT-X-MEDIA:(?=.*TYPE=AUDIO)(?=.*URI=)/mi.test(text)) {
      throw new Error('Separate audio playlists are not supported.');
    }
    return root.BeyondPlaylist.filter(text, url, isContent);
  }

  async function readBytes(response, stats, limit) {
    const size = Number(response.headers.get('content-length'));
    if (size > limit || !response.body) throw new Error('Unsupported stream response.');
    stats.total = size || 0;
    const reader = response.body.getReader();
    let bytes = new Uint8Array(size || Math.min(65536, limit));
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      const end = stats.loaded + result.value.byteLength;
      if (end > limit) throw new Error('Streaming response too large for the TV.');
      if (end > bytes.length) {
        const larger = new Uint8Array(Math.min(limit, Math.max(end, bytes.length * 2)));
        larger.set(bytes);
        bytes = larger;
      }
      bytes.set(result.value, stats.loaded);
      stats.loaded = end;
    }
    stats.total = stats.loaded;
    return stats.loaded === bytes.length ? bytes : bytes.slice(0, stats.loaded);
  }

  function loader(report, failure) {
    return class ProtectedLoader {
      constructor() {
        this.stats = {
          aborted: false, loaded: 0, total: 0, retry: 0, chunkCount: 0, bwEstimate: 0,
          loading: { start: 0, first: 0, end: 0 },
          parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 }
        };
        this.context = null;
      }

      load(context, config, callbacks) {
        this.context = context;
        this.callbacks = callbacks;
        this.controller = new AbortController();
        const stats = this.stats;
        stats.loading.start = performance.now();
        this.timer = setTimeout(() => {
          this.stop();
          callbacks.onTimeout(stats, context, null);
        }, 18000);
        this.request(context).then(({ data, response }) => {
          if (this.done) return;
          clearTimeout(this.timer);
          this.done = true;
          stats.loading.end = performance.now();
          if (callbacks.onProgress) callbacks.onProgress(stats, context, data, response);
          callbacks.onSuccess({ url: response.url, data, code: response.status }, stats, context, response);
        }, error => {
          if (this.done) return;
          clearTimeout(this.timer);
          this.done = true;
          this.controller.abort();
          const message = error instanceof TypeError
            ? 'The host refused the request or redirected the stream.' : error.message;
          callbacks.onError({ code: 403, text: message }, context, null, stats);
          failure(message);
        });
      }

      async request(context) {
        const fragment = context.type === 'media-fragment';
        if (!fragment && context.type !== 'manifest' && context.type !== 'level') {
          throw new Error('Unsupported player request.');
        }
        const url = root.BeyondNetwork.address(context.url, false);
        const response = await fetch(url, {
          signal: this.controller.signal, credentials: 'omit', redirect: 'error',
          mode: 'cors', referrerPolicy: 'no-referrer', cache: 'no-store'
        });
        if (response.status !== 200 || response.redirected) throw new Error('The media host declined this request.');
        this.stats.loading.first = performance.now();
        const bytes = await readBytes(response, this.stats, (fragment ? 24 : 1) * MB);
        if (fragment) return { data: bytes.buffer, response };
        const result = inspect(new TextDecoder('utf-8', { fatal: true }).decode(bytes), url);
        if (!this.done) report(result);
        return { data: result.text, response };
      }

      stop() {
        if (this.done) return;
        this.done = true;
        clearTimeout(this.timer);
        this.stats.aborted = true;
        if (this.controller) this.controller.abort();
      }

      abort() {
        if (this.done) return;
        this.stop();
        if (this.callbacks && this.callbacks.onAbort) this.callbacks.onAbort(this.stats, this.context, null);
      }

      destroy() {
        this.stop();
        this.callbacks = null;
        this.context = null;
      }
    };
  }

  function attach(video, url, report, fail) {
    const Hls = root.Hls;
    if (!Hls || !Hls.isSupported() || !root.AbortController || !root.TextDecoder) {
      throw new Error('This device cannot play filtered HLS streams.');
    }
    const hls = new Hls({
      loader: loader(report, fail),
      enableWorker: false, enableSoftwareAES: false, enableInterstitialPlayback: false,
      autoStartLoad: false, progressive: false, testBandwidth: false,
      maxBufferLength: 15, maxMaxBufferLength: 30, maxBufferSize: 24 * MB, backBufferLength: 10
    });
    hls.on(Hls.Events.ERROR, (_, detail) => {
      if (detail.fatal) fail((detail.response && detail.response.text) || 'This stream cannot be played with protection enabled.');
    });
    hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
      // Keep one timeline. Different renditions can have different ad markers.
      const levels = data.levels;
      let chosen = -1;
      for (let i = 0; i < levels.length; i++) {
        const level = levels[i];
        try {
          if (!isContent(level.uri)) continue;
        } catch (_) { continue; }
        if (chosen < 0 || (level.height <= 1080 &&
            (levels[chosen].height > 1080 || level.bitrate > levels[chosen].bitrate))) chosen = i;
      }
      if (chosen < 0) { fail('No permitted version of this stream is available.'); return; }
      hls.startLevel = chosen;
      hls.loadLevel = chosen;
      hls.startLoad();
    });
    hls.attachMedia(video);
    hls.loadSource(url);
    return () => hls.destroy();
  }

  root.BeyondStream = { attach, inspect };
})(window);
