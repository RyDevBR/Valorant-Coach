'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createHarness({ responseSize = 250 } = {}) {
  const listeners = {};
  const cached = [];
  const cache = {
    put: async request => { cached.push(request.url); }
  };
  const sandbox = {
    URL,
    self: {
      location: { origin: 'https://coach.test' },
      addEventListener: (name, handler) => { listeners[name] = handler; },
      skipWaiting: async () => {},
      clients: { claim: async () => {} }
    },
    caches: {
      match: async () => undefined,
      open: async () => cache,
      keys: async () => []
    },
    fetch: async request => ({
      ok: true,
      status: 200,
      type: 'basic',
      headers: {
        get: name => name.toLowerCase() === 'content-length' ? String(responseSize) : null,
        has: () => false
      },
      clone() { return this; }
    }),
    Promise
  };
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), sandbox, { filename: 'sw.js' });

  async function dispatch({ url, destination = '', range = false, mode = 'no-cors' }) {
    let responsePromise = null;
    const request = {
      url,
      method: 'GET',
      destination,
      mode,
      headers: { has: name => name.toLowerCase() === 'range' && range }
    };
    listeners.fetch({
      request,
      respondWith: promise => { responsePromise = Promise.resolve(promise); }
    });
    if (!responsePromise) return { intercepted: false };
    await responsePromise;
    await new Promise(resolve => setImmediate(resolve));
    return { intercepted: true };
  }

  return { dispatch, cached };
}

test('video and audio requests bypass the offline cache entirely', async () => {
  const h = createHarness();
  assert.deepEqual(await h.dispatch({ url: 'https://coach.test/trailer.mp4', destination: 'video' }), { intercepted: false });
  assert.deepEqual(await h.dispatch({ url: 'https://coach.test/sound.ogg', destination: 'audio' }), { intercepted: false });
  assert.deepEqual(await h.dispatch({ url: 'https://coach.test/clips/demo.webm' }), { intercepted: false });
  assert.deepEqual(h.cached, []);
});

test('HTTP Range requests bypass the offline cache', async () => {
  const h = createHarness();
  assert.deepEqual(await h.dispatch({ url: 'https://coach.test/asset.bin', range: true }), { intercepted: false });
  assert.deepEqual(h.cached, []);
});

test('large static assets are served but are not written to the cache', async () => {
  const h = createHarness({ responseSize: 2_000_000 });
  assert.deepEqual(await h.dispatch({ url: 'https://coach.test/large-image.png', destination: 'image' }), { intercepted: true });
  assert.deepEqual(h.cached, []);
});

test('small same-origin assets can be cached for offline app use', async () => {
  const h = createHarness({ responseSize: 24_000 });
  assert.deepEqual(await h.dispatch({ url: 'https://coach.test/responsive.css', destination: 'style' }), { intercepted: true });
  assert.deepEqual(h.cached, ['https://coach.test/responsive.css']);
});

test('external origins are never intercepted by the app service worker', async () => {
  const h = createHarness();
  assert.deepEqual(await h.dispatch({ url: 'https://example.com/video.mp4', destination: 'video' }), { intercepted: false });
  assert.deepEqual(h.cached, []);
});


test('offline navigation falls back to the requested Coach page, not only the homepage', async () => {
  const listeners = {};
  const cachedAppPage = { name: 'Coach NEXT app shell' };
  const cache = {
    match: async request => {
      const href = typeof request === 'string' ? request : request.url;
      return href === 'https://coach.test/Coach_NEXT.html.html' ? cachedAppPage : undefined;
    },
    put: async () => {}
  };
  const sandbox = {
    URL,
    self: {
      location: { origin: 'https://coach.test' },
      registration: { scope: 'https://coach.test/' },
      addEventListener: (name, handler) => { listeners[name] = handler; }
    },
    caches: { open: async () => cache },
    fetch: async () => { throw new TypeError('offline'); },
    Promise
  };
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), sandbox, { filename: 'sw.js' });

  let responsePromise;
  listeners.fetch({
    request: {
      url: 'https://coach.test/Coach_NEXT.html.html',
      method: 'GET',
      destination: 'document',
      mode: 'navigate',
      headers: { has: () => false }
    },
    respondWith: promise => { responsePromise = Promise.resolve(promise); }
  });

  assert.equal(await responsePromise, cachedAppPage);
});
