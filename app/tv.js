(function (window) {
  'use strict';

  // LG's Application Manager accepts a single known app ID per request.
  // https://webostv.developer.lge.com/develop/references/application-manager
  const manager = 'luna://com.webos.applicationManager';
  const service = window.webOS && window.webOS.service;
  const hasSDK = !!service && typeof service.request === 'function';
  const isTV = hasSDK || typeof window.PalmServiceBridge === 'function';

  function request(method, parameters) {
    if (!isTV) {
      return Promise.reject(new Error('Preview only. Open BeyondOS on your LG TV to use this shortcut.'));
    }

    return new Promise((resolve, reject) => {
      // Hold the native request until the callback runs, even if GC occurs first.
      let handle;
      const timeout = setTimeout(() => {
        reject(new Error('The TV did not respond. Try again.'));
        if (handle && typeof handle.cancel === 'function') {
          try { handle.cancel(); } catch (_) { /* The request may already be closed. */ }
        }
      }, 5000);

      function receive(response) {
        clearTimeout(timeout);
        try {
          const data = typeof response === 'string' ? JSON.parse(response) : response;
          if (data && data.returnValue === true) {
            resolve(data);
          } else if (data && data.errorCode === -101) {
            reject(new Error('App not found. Check it is installed on this TV.'));
          } else {
            reject(new Error((data && data.errorText) || 'The TV could not complete the request.'));
          }
        } catch (_) {
          reject(new Error('The TV sent an unreadable response.'));
        }
      }

      try {
        if (hasSDK) {
          handle = service.request(manager, { method, parameters, onComplete: receive });
        } else {
          // Packaged webOS apps have this bridge even without a bundled SDK.
          handle = new window.PalmServiceBridge();
          handle.onservicecallback = receive;
          handle.call(manager + '/' + method, JSON.stringify(parameters));
        }
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    });
  }

  window.TV = {
    isTV,
    async launch(id) {
      await request('launch', { id });
    },
    async installed(id) {
      const data = await request('getAppLoadStatus', { appId: id });
      if (typeof data.exist !== 'boolean') {
        throw new Error('The TV could not confirm installation.');
      }
      return data.exist;
    },
    exit() {
      if (isTV) window.close();
    }
  };
})(window);
