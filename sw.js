/* =========================================================
   学習アプリ用 Service Worker（オフライン対応）
   ・置き場所：index.html と同じフォルダ（リポジトリのいちばん上）
   ・方針：ネットワーク優先。つながっていれば毎回最新を取り、
           つながらない・遅いときだけ、前に保存したもの（キャッシュ）を使う
   ・GAS への送信、AI先生（Netlify）、他のサイトへの通信には一切さわらない
   ・古い iPad の Safari でも動くように、ES5 の書き方だけで書いている
   ========================================================= */
var APP_PREFIX = 'juku-app-cache-';   /* この名前で始まるキャッシュだけを管理する（同じ github.io の別アプリは消さない） */
var CACHE_VERSION = 'v11';             /* 下の PRECACHE_URLS を変えたときだけ v2, v3… と上げる */
var CACHE_NAME = APP_PREFIX + CACHE_VERSION;

/* はじめに保存しておくファイル。ないファイルがあってもエラーにはならない（とばすだけ） */
var PRECACHE_URLS = [
  './',
  './index.html',
  './honban.html',
  './zentoushou.html',
  './zentoushou_social.js',
  './zentoushou_map.js',
  './zentoushou_kurashi.js',
  './zentoushou_science.js',
  './zentoushou_math.js',
  './zentoushou_japanese.js',
  './eiken.html',
  './kids_en.html',
  './zukei.html',
  './questions.json',
  './kanjistroke.json',
  './eiken.json',
  './eiken_words.json',
  './ai_tutor.js',
  './eiken_words.js',
  './eiken_grammar.js',
  './study_logger.js',
  './study_sync.js',
  './study_coach.js',
  './miwake.js',
  './yomi.js',
  './pwa.js',
  './manifest.json',
  './manifest_eiken.json',
  './manifest_kids.json',
  './manifest_zukei.json',
  './icons/juku-180.png', './icons/juku-192.png', './icons/juku-512.png',
  './icons/eiken-180.png', './icons/eiken-192.png', './icons/eiken-512.png',
  './icons/kids-180.png', './icons/kids-192.png', './icons/kids-512.png',
  './icons/zukei-180.png', './icons/zukei-192.png', './icons/zukei-512.png'
];

/* ネットワークを待つ時間（ミリ秒）。これをこえたら、保存済みのものがあればそれを先に出す */
var WAIT_PAGE = 4000;    /* HTML */
var WAIT_OTHER = 8000;   /* JSON・JS など（questions.json は大きいので長め） */

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      /* 1つずつ保存して、失敗したものはとばす（addAll は1つでも失敗すると全部失敗するため） */
      return Promise.all(PRECACHE_URLS.map(function (url) {
        return fetch(new Request(url, { cache: 'reload' })).then(function (res) {
          if (res && res.ok) return cache.put(url, res);
        }).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        /* このアプリの古いキャッシュだけ消す */
        if (k.indexOf(APP_PREFIX) === 0 && k !== CACHE_NAME) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isSameOrigin(url) {
  return url.indexOf(self.location.origin + '/') === 0;
}
function inScope(url) {
  return url.indexOf(self.registration.scope) === 0;
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  /* ① GET 以外（GAS への POST・sendBeacon など）は、さわらない */
  if (req.method !== 'GET') return;
  var url = req.url;
  /* ② http/https 以外、別のサイト（script.google.com・Netlify・CDN など）、このアプリの外は、さわらない */
  if (url.indexOf('http') !== 0) return;
  if (!isSameOrigin(url) || !inScope(url)) return;
  /* ③ 音声などの部分読み込みは、さわらない */
  if (req.headers.get('range')) return;

  var isPage = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') >= 0;
  event.respondWith(networkFirst(event, req, isPage ? WAIT_PAGE : WAIT_OTHER, isPage));
});

function fromCache(req, isPage) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) return hit;
      /* study_logger.js?v=6 などは、?v= を無視してさがす */
      return cache.match(req, { ignoreSearch: true }).then(function (hit2) {
        if (hit2 || !isPage) return hit2;
        /* ページ：末尾の / や ? のちがいで見つからないときは、index.html を出す */
        return cache.match('./index.html');
      });
    });
  });
}

function networkFirst(event, req, wait, isPage) {
  return new Promise(function (resolve) {
    var done = false;
    function finish(res) { if (!done && res) { done = true; resolve(res); return true; } return false; }

    var net = fetch(req);
    /* 届いた最新のものを保存（ページに渡すより先にコピーを取る） */
    event.waitUntil(net.then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        return caches.open(CACHE_NAME).then(function (cache) { return cache.put(req, copy); });
      }
    }).catch(function () {}));

    /* ネットワークが返ってきたら、それを使う */
    net.then(function (res) {
      if (res && res.ok) { finish(res); return; }
      /* 404 などのとき：保存済みがあればそれ、なければネットワークの返事をそのまま */
      fromCache(req, isPage).then(function (hit) { if (!finish(hit)) finish(res); });
    }).catch(function () {
      /* オフライン・通信エラー：保存済みを使う */
      fromCache(req, isPage).then(function (hit) {
        if (!finish(hit)) finish(new Response('オフラインのため読み込めませんでした。インターネットにつないでから開き直してください。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
      });
    });

    /* 回線が弱くて遅いとき：待ちきれなければ保存済みを先に出す（ネットワークはそのまま続けて、届いたら保存を更新） */
    setTimeout(function () {
      if (done) return;
      fromCache(req, isPage).then(function (hit) { finish(hit); });
    }, wait);
  });
}
