/* =========================================================
   pwa.js：オフライン対応の登録と、学習ログの未送信表示
   ・各ページの </body> の直前（ほかの script のあと）で読み込む
   ・古い iPad の Safari でも動くように ES5 だけで書いている
   ・学習ログ（study_logger.js）の中身は変えない。window.SLOG があるときだけ使う
   ========================================================= */
(function () {
  /* ---- ① Service Worker の登録（オフラインで開けるようにする） ----
     自動の再読み込みはしない。新しいファイルは「次に開いたとき・次に読み込んだとき」に使われる */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      try { navigator.serviceWorker.register('./sw.js', { scope: './' })['catch'](function () {}); } catch (e) {}
    });
  }

  /* ---- ② 学習ログ：ネットにつながりなおしたら未送信を送る ---- */
  function flush() { try { if (window.SLOG && typeof window.SLOG._flush === 'function') window.SLOG._flush(); } catch (e) {} }
  function count() {
    try {
      if (!window.SLOG || typeof window.SLOG._queue !== 'function') return 0;
      var q = window.SLOG._queue();
      if (!q) return 0;
      if (typeof q.length === 'number') return q.length;
      // 解いている途中の回（study_logger が毎問ここに保存している）は数えない
      var cur = null; try { cur = (typeof window.SLOG._cur === 'function') ? window.SLOG._cur() : null; } catch (e2) {}
      var cs = cur && cur.sid;
      var n = 0; for (var k in q) { if (Object.prototype.hasOwnProperty.call(q, k) && k !== cs) n++; } return n;
    } catch (e) { return 0; }
  }

  /* ---- ③ 未送信があるときだけ、画面の上のはしに小さく表示（タップで送り直す） ---- */
  var B = null;
  function badge() {
    var n = count();
    if (!B) {
      if (!n || !document.body) return;
      B = document.createElement('button');
      B.type = 'button';
      B.setAttribute('aria-label', '学習ログの未送信');
      B.style.cssText = 'position:fixed;top:2px;left:50%;-webkit-transform:translateX(-50%);transform:translateX(-50%);z-index:9999;' +
        'font-size:11px;line-height:1.4;padding:2px 10px;border-radius:10px;border:1px solid #d9b26b;background:#fff7e6;color:#7a5200;opacity:.92;font-family:inherit';
      B.onclick = function () { B.textContent = '送信中…'; flush(); setTimeout(badge, 4000); };
      document.body.appendChild(B);
    }
    B.style.display = n ? 'block' : 'none';
    if (n) B.textContent = '未送信 ' + n + '件' + (navigator.onLine === false ? '（オフライン）' : '・タップで送る');
  }
  window.addEventListener('online', function () { setTimeout(flush, 1500); setTimeout(badge, 6000); });
  window.addEventListener('offline', badge);
  window.addEventListener('load', function () { setTimeout(badge, 5000); });
  setInterval(badge, 15000);
})();
