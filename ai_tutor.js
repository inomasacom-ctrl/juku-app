/* ai_tutor.js — 中学受験問題アプリ フェーズ1（AI家庭教師＆上位AI費用警告ガード）
 * index.html の </body> 直前に <script src="ai_tutor.js"></script> を1行追加するだけで動作します。
 * 既存の index.html の構造・保存データ・漢字採点PIN（kgPin）を壊さず連携します。
 */
(function () {
  'use strict';

  var CFG_KEY = 'jai_cfg_v1';
  var USAGE_KEY = 'jai_use_v1';
  var LOG_KEY_PREFIX = 'jai_log_v1_';

  var AI_CFG = {
    endpoint: '/.netlify/functions/ai-tutor',
    passcode: '',
    liteDailyMax: 30,
    proDailyMax: 3,
    maxTurnsPerQ: 5,
    proRequirePin: false
  };

  var AI_ST = {
    open: false,
    busy: false,
    msgs: [],       // {role:'user'|'model', text:string, tier?:'lite'|'pro', hasImg?:boolean}
    turns: 0,
    qId: null
  };

  function g(id) { return document.getElementById(id); }
  function todayKey() {
    if (typeof window.todayStr === 'function') return window.todayStr();
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function curProf() { return (typeof window.PROF !== 'undefined') ? window.PROF : 1; }
  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---- 設定・利用回数・会話ログの読み書き ---- */
  function loadCfg() {
    try {
      var raw = localStorage.getItem(CFG_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (typeof o.endpoint === 'string' && o.endpoint.trim()) AI_CFG.endpoint = o.endpoint.trim();
        if (typeof o.passcode === 'string') AI_CFG.passcode = o.passcode;
        if (o.liteDailyMax >= 1) AI_CFG.liteDailyMax = parseInt(o.liteDailyMax, 10);
        if (o.proDailyMax >= 0) AI_CFG.proDailyMax = parseInt(o.proDailyMax, 10);
        if (o.maxTurnsPerQ >= 1) AI_CFG.maxTurnsPerQ = parseInt(o.maxTurnsPerQ, 10);
        if (typeof o.proRequirePin === 'boolean') AI_CFG.proRequirePin = o.proRequirePin;
      }
    } catch (e) {}
  }
  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(AI_CFG)); } catch (e) {}
  }

  function loadUsage() {
    var td = todayKey();
    try {
      var raw = localStorage.getItem(USAGE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.date === td) return { date: td, lite: o.lite || 0, pro: o.pro || 0 };
      }
    } catch (e) {}
    return { date: td, lite: 0, pro: 0 };
  }
  function bumpUsage(tier) {
    var u = loadUsage();
    if (tier === 'pro') u.pro++;
    else u.lite++;
    try { localStorage.setItem(USAGE_KEY, JSON.stringify(u)); } catch (e) {}
    updateBadges();
  }

  function loadLogs() {
    try {
      var raw = localStorage.getItem(LOG_KEY_PREFIX + curProf());
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function pushLog(entry) {
    var arr = loadLogs();
    arr.push(entry);
    if (arr.length > 40) arr = arr.slice(-40);
    try { localStorage.setItem(LOG_KEY_PREFIX + curProf(), JSON.stringify(arr)); } catch (e) {}
  }

  /* ---- CSS注入 ---- */
  function injectStyles() {
    if (g('AI_TUTOR_CSS')) return;
    var st = document.createElement('style');
    st.id = 'AI_TUTOR_CSS';
    st.textContent = [
      '.ait-btn{background:#fff;color:#2558c8;border:1.5px solid #2558c8;border-radius:8px;padding:12px 14px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;min-height:48px;-webkit-appearance:none;touch-action:manipulation}',
      '.ait-btn.on{background:#eaf0fd}',
      '.ait-box{display:none;margin-top:12px;border:1.5px solid #bfd2fb;border-radius:12px;background:#f8faff;padding:12px}',
      '.ait-box.on{display:block}',
      '.ait-hd{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;flex-wrap:wrap}',
      '.ait-ttl{font-size:14px;font-weight:700;color:#1a3a8f}',
      '.ait-stat{font-size:11px;color:#6b6860}',
      '.ait-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}',
      '.ait-chip{border:1px solid #9ab7f5;background:#fff;color:#1a3a8f;border-radius:16px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;touch-action:manipulation}',
      '.ait-chip:active{background:#eaf0fd}',
      '.ait-chip.ko{border-color:#d88aa4;color:#72243e;background:#fff7fa}',
      '.ait-pro-area{margin-top:8px;padding:8px 10px;border:1.5px dashed #d9911a;border-radius:10px;background:#fffaf0}',
      '.ait-pro-lbl{font-size:11px;font-weight:700;color:#8a5200;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center}',
      '.ait-pro-row{display:flex;gap:6px;flex-wrap:wrap}',
      '.ait-pro-btn{border:1.5px solid #c97a00;background:#fff3d6;color:#7a4400;border-radius:8px;padding:8px 10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;flex:1;min-width:130px;touch-action:manipulation}',
      '.ait-pro-btn:active{background:#ffe5ad}',
      '.ait-msgs{max-height:280px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin:10px 0;padding:2px}',
      '.ait-m{padding:9px 11px;border-radius:10px;font-size:13px;line-height:1.75;white-space:pre-wrap;word-break:break-word}',
      '.ait-m.u{background:#2558c8;color:#fff;align-self:flex-end;max-width:88%}',
      '.ait-m.a{background:#fff;border:1px solid #d7e2fa;color:#1a1917;align-self:flex-start;max-width:94%}',
      '.ait-m.a.pro{border-color:#e0a84b;background:#fffdf6}',
      '.ait-tag{display:inline-block;font-size:10px;font-weight:700;padding:1px 6px;border-radius:10px;margin-bottom:4px}',
      '.ait-tag.lite{background:#eaf0fd;color:#1a3a8f}',
      '.ait-tag.pro{background:#fdf4e3;color:#8a5200;border:1px solid #e0a84b}',
      '.ait-inrow{display:flex;gap:6px;align-items:flex-end}',
      '.ait-inp{flex:1;border:1.5px solid #ccc9be;border-radius:8px;padding:9px 10px;font-size:14px;font-family:inherit;resize:none;min-height:42px;max-height:100px;background:#fff}',
      '.ait-send{background:#2558c8;color:#fff;border:none;border-radius:8px;padding:10px 14px;font-size:13px;font-weight:700;cursor:pointer;min-height:42px;font-family:inherit;white-space:nowrap}',
      '.ait-send:disabled{opacity:.45;cursor:not-allowed}',
      '.ait-err{font-size:12px;color:#c0392b;margin-top:6px;line-height:1.5}',
      '.ait-ov{position:fixed;inset:0;background:rgba(20,20,18,.55);display:none;align-items:center;justify-content:center;z-index:80;padding:16px}',
      '.ait-ov.on{display:flex}',
      '.ait-md{background:#fff;border-radius:14px;padding:18px;width:100%;max-width:380px;box-shadow:0 8px 28px rgba(0,0,0,.22)}',
      '.ait-md-t{font-size:16px;font-weight:800;color:#8a4500;margin-bottom:8px;display:flex;align-items:center;gap:6px}',
      '.ait-md-warn{background:#fff4e0;border:1.5px solid #e09b2d;border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.7;color:#5c3200;margin-bottom:10px}',
      '.ait-md-meta{font-size:12px;color:#6b6860;margin-bottom:12px;line-height:1.6}',
      '.ait-md-in{width:100%;border:1.5px solid #ccc9be;border-radius:8px;padding:9px;font-size:14px;min-height:70px;margin-bottom:10px;font-family:inherit}',
      '.ait-md-btns{display:flex;gap:8px}',
      '.ait-md-c{flex:1;padding:11px;border:1.5px solid #ccc9be;background:#f5f4f0;color:#333;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit}',
      '.ait-md-ok{flex:1.2;padding:11px;border:none;background:#c97a00;color:#fff;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit}',
      '.ait-md-ok:disabled{opacity:.45;cursor:not-allowed}',
      '.ait-rep-card{background:#fffaf0;border:1.5px solid #e0a84b;border-radius:12px;padding:14px;margin-bottom:12px}',
      '.ait-rep-out{margin-top:10px;background:#fff;border:1px solid #e5d2ad;border-radius:8px;padding:12px;font-size:13px;line-height:1.85;white-space:pre-wrap;display:none}',
      '.ait-rep-out.on{display:block}',
      '.ait-log-box{max-height:160px;overflow-y:auto;background:#f5f4f0;border:1px solid #e5e3dc;border-radius:8px;padding:8px;font-size:11px;line-height:1.6;color:#444;margin-top:6px}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---- 現在の問題と入力中の答えを取得 ---- */
  function getCurQuestion() {
    if (typeof window.SE === 'undefined' || !window.SE || !window.SE.qs) return null;
    return window.SE.qs[window.SE.idx] || null;
  }

  function getUserAnswerText() {
    if (typeof window.SE === 'undefined' || !window.SE) return '';
    if (window.SE.subs && window.SE.subs.length) {
      var parts = [];
      for (var i = 0; i < window.SE.subs.length; i++) {
        var ta = g('TA' + window.SE.subs[i].n);
        if (ta && ta.value.trim()) parts.push('(' + window.SE.subs[i].n + ') ' + ta.value.trim());
      }
      return parts.join('\n');
    }
    var ta0 = g('TA0');
    return ta0 ? ta0.value.trim() : '';
  }

  /* ---- 上位AI 費用警告モーダル（＋任意で保護者4桁PIN） ---- */
  function openProWarning(opts) {
    // opts: { title, desc, needText, textPlaceholder, needImage, okLabel, onConfirm(payload) }
    var u = loadUsage();
    if (AI_CFG.proDailyMax > 0 && u.pro >= AI_CFG.proDailyMax) {
      alert('きょうの「じっくりAI（上位モデル）」の上限（' + AI_CFG.proDailyMax + '回）に達しました。\nまた明日使うか、設定画面で保護者の方に上限を確認してもらってください。');
      return;
    }

    var ov = g('AIT_PRO_OV');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'AIT_PRO_OV';
      ov.className = 'ait-ov';
      document.body.appendChild(ov);
    }

    var pinNote = AI_CFG.proRequirePin
      ? '※ 保護者設定により、このあと<b>4けたの暗証番号</b>の入力が必要です。'
      : '※ ふだんの質問は青い「通常AI」を使ってね。じっくりAIは必要なときだけ使おう。';

    var extraHtml = '';
    if (opts.needText) {
      extraHtml += '<textarea id="AIT_PRO_TXT" class="ait-md-in" placeholder="' + esc(opts.textPlaceholder || '入力してください...') + '"></textarea>';
    }
    if (opts.needImage) {
      extraHtml += '<div style="margin-bottom:10px">'
        + '<input type="file" id="AIT_PRO_FILE" accept="image/*" capture="environment" style="font-size:13px;width:100%">'
        + '<div id="AIT_PRO_PREV" style="margin-top:6px;text-align:center"></div>'
        + '<textarea id="AIT_PRO_IMGMSG" class="ait-md-in" style="min-height:48px;margin-top:6px" placeholder="ひとこと（例：2行目であってる？どこでまちがえた？）※空でもOK"></textarea>'
        + '</div>';
    }

    ov.innerHTML = '<div class="ait-md">'
      + '<div class="ait-md-t">&#9888;&#65039; ' + esc(opts.title) + '</div>'
      + '<div class="ait-md-warn">'
      + '<b>別途AI利用料がかかる「上位モデル」を使います。</b><br>'
      + esc(opts.desc) + '<br>'
      + '<span style="font-size:11px">（1回あたり数円ていどの通信・API料金が発生します。むやみに連打しないでね）</span>'
      + '</div>'
      + '<div class="ait-md-meta">きょうのじっくりAI利用：<b>' + u.pro + ' / ' + (AI_CFG.proDailyMax || '無制限') + ' 回</b><br>' + pinNote + '</div>'
      + extraHtml
      + '<div id="AIT_PRO_ERR" class="ait-err"></div>'
      + '<div class="ait-md-btns">'
      + '<button type="button" class="ait-md-c" id="AIT_PRO_NO">やめておく</button>'
      + '<button type="button" class="ait-md-ok" id="AIT_PRO_YES">' + esc(opts.okLabel || '費用がかかるのを理解して使う') + '</button>'
      + '</div></div>';

    ov.classList.add('on');

    var resizedImg = null;
    if (opts.needImage) {
      var finp = g('AIT_PRO_FILE');
      finp.addEventListener('change', function () {
        var f = finp.files && finp.files[0];
        if (!f) { resizedImg = null; return; }
        g('AIT_PRO_ERR').textContent = '画像をちいさく調整中...';
        resizeImageFile(f, 1024, 0.76, function (err, res) {
          if (err) {
            g('AIT_PRO_ERR').textContent = err;
            resizedImg = null;
            return;
          }
          resizedImg = res;
          g('AIT_PRO_ERR').textContent = '';
          g('AIT_PRO_PREV').innerHTML = '<img src="' + res.dataUrl + '" style="max-width:100%;max-height:140px;border-radius:6px;border:1px solid #ddd">';
        });
      });
    }

    g('AIT_PRO_NO').onclick = function () { ov.classList.remove('on'); };
    g('AIT_PRO_YES').onclick = function () {
      var payload = {};
      if (opts.needText) {
        var txt = (g('AIT_PRO_TXT').value || '').trim();
        if (!txt) { g('AIT_PRO_ERR').textContent = '自分の解き方や考え方を入力してから押してください。'; return; }
        payload.text = txt;
      }
      if (opts.needImage) {
        if (!resizedImg) { g('AIT_PRO_ERR').textContent = 'ノートの写真を選んで（撮影して）から押してください。'; return; }
        payload.imageBase64 = resizedImg.base64;
        payload.imageMime = resizedImg.mime;
        payload.text = (g('AIT_PRO_IMGMSG').value || '').trim() || 'このノートの解き方を見て、どこまで合っているかと、見直すところを教えてください。';
      }

      var proceed = function () {
        ov.classList.remove('on');
        opts.onConfirm(payload);
      };

      if (AI_CFG.proRequirePin && typeof window.kgPin === 'function') {
        ov.classList.remove('on');
        window.kgPin('じっくりAIを使うには保護者の暗証番号を入れてください', function () {
          opts.onConfirm(payload);
        });
      } else {
        proceed();
      }
    };
  }

  /* ---- 画像の自動縮小（通信量・トークン節約） ---- */
  function resizeImageFile(file, maxSide, quality, cb) {
    var reader = new FileReader();
    reader.onerror = function () { cb('画像の読み込みに失敗しました'); };
    reader.onload = function (ev) {
      var img = new Image();
      img.onerror = function () { cb('画像ファイルを開けませんでした'); };
      img.onload = function () {
        var w = img.width, h = img.height;
        var ratio = Math.min(1, maxSide / Math.max(w, h));
        var tw = Math.max(1, Math.round(w * ratio));
        var th = Math.max(1, Math.round(h * ratio));
        var cv = document.createElement('canvas');
        cv.width = tw; cv.height = th;
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, tw, th);
        ctx.drawImage(img, 0, 0, tw, th);
        try {
          var dataUrl = cv.toDataURL('image/jpeg', quality);
          var base64 = dataUrl.split(',')[1] || '';
          cb(null, { dataUrl: dataUrl, base64: base64, mime: 'image/jpeg' });
        } catch (e) {
          cb('画像の変換に失敗しました');
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---- サーバーへのリクエスト送信 ---- */
  function callTutorApi(reqBody, onDone) {
    var headers = { 'Content-Type': 'application/json' };
    if (AI_CFG.passcode) headers['X-App-Passcode'] = AI_CFG.passcode;

    fetch(AI_CFG.endpoint, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(reqBody)
    })
      .then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
      })
      .then(function (res) {
        if (!res.ok) {
          onDone((res.data && res.data.error) || ('エラーが発生しました (' + res.status + ')'), null);
        } else {
          onDone(null, res.data);
        }
      })
      .catch(function (e) {
        onDone('通信できませんでした。ネット接続や設定画面のAI接続URLを確認してください。(' + (e && e.message ? e.message : '') + ')', null);
      });
  }

  /* ---- 問題画面（PG1）へのUI組み込み ---- */
  function renderMsgs() {
    var box = g('AIT_MSGS');
    if (!box) return;
    if (!AI_ST.msgs.length) {
      box.innerHTML = '<div style="font-size:12px;color:#6b6860;padding:4px 2px">わからないところを上のボタンから選ぶか、下のらんに書いて聞いてみよう！（答えはすぐには言わず、ヒントを出すよ）</div>';
      return;
    }
    var h = '';
    for (var i = 0; i < AI_ST.msgs.length; i++) {
      var m = AI_ST.msgs[i];
      if (m.role === 'user') {
        h += '<div class="ait-m u">' + (m.hasImg ? '&#128247; [ノート写真添付]\n' : '') + esc(m.text) + '</div>';
      } else {
        var isPro = m.tier === 'pro';
        var tag = isPro ? '<div class="ait-tag pro">&#129504; じっくりAI</div><br>' : '<div class="ait-tag lite">&#129302; AI先生</div><br>';
        h += '<div class="ait-m a' + (isPro ? ' pro' : '') + '">' + tag + esc(m.text) + '</div>';
      }
    }
    box.innerHTML = h;
    box.scrollTop = box.scrollHeight;
  }

  function updateBadges() {
    var u = loadUsage();
    var st = g('AIT_STAT');
    if (st) st.textContent = 'この問題：' + AI_ST.turns + '/' + AI_CFG.maxTurnsPerQ + '回 ｜ きょう通常：' + u.lite + '/' + AI_CFG.liteDailyMax;
    var pl = g('AIT_PRO_CNT');
    if (pl) pl.textContent = 'きょう ' + u.pro + '/' + AI_CFG.proDailyMax + '回';
    renderCfgCard();
  }

  function sendChat(userText, opts) {
    opts = opts || {};
    var mode = opts.mode || 'hint';
    var tier = opts.tier || 'lite';
    var q = getCurQuestion();
    if (!q) return;
    if (AI_ST.busy) return;

    var u = loadUsage();
    if (tier === 'lite' && u.lite >= AI_CFG.liteDailyMax) {
      g('AIT_ERR').textContent = 'きょうの通常AIの利用上限（' + AI_CFG.liteDailyMax + '回）に達しました。また明日使おう！';
      return;
    }
    if (tier === 'lite' && AI_ST.turns >= AI_CFG.maxTurnsPerQ) {
      g('AIT_ERR').textContent = 'この問題で聞ける回数（' + AI_CFG.maxTurnsPerQ + '回）になりました。ヒントや解説も見て考えてみよう！';
      return;
    }

    AI_ST.busy = true;
    g('AIT_ERR').textContent = '';
    var sendBtn = g('AIT_SEND');
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = '考え中...'; }

    AI_ST.msgs.push({ role: 'user', text: userText, hasImg: !!opts.imageBase64 });
    renderMsgs();

    var apiMsgs = AI_ST.msgs.map(function (m) { return { role: m.role, text: m.text }; });
    var qData = {
      id: q.id,
      subject: q.subject,
      unit: q.unit,
      diff: q.diff,
      question: q.question,
      answer: q.answer,
      hint: q.hint || '',
      hints: q.hints || [],
      explanation: q.explanation || '',
      point: q.point || '',
      rubric: q.rubric || [],
      passage: q.passage || '',
      passage_title: q.passage_title || ''
    };

    callTutorApi({
      mode: mode,
      tier: tier,
      confirmedPro: tier === 'pro',
      questionData: qData,
      messages: apiMsgs,
      imageBase64: opts.imageBase64 || '',
      imageMime: opts.imageMime || ''
    }, function (err, data) {
      AI_ST.busy = false;
      if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = '送る'; }
      if (err) {
        AI_ST.msgs.pop(); // 失敗した送信は戻す
        renderMsgs();
        g('AIT_ERR').textContent = err;
        return;
      }
      AI_ST.turns++;
      bumpUsage(data.tier || tier);
      AI_ST.msgs.push({ role: 'model', text: data.reply, tier: data.tier || tier });
      renderMsgs();
      pushLog({
        d: todayKey(),
        sub: q.subject,
        unit: q.unit || '',
        mode: mode,
        tier: data.tier || tier,
        q: userText.slice(0, 60)
      });
    });
  }

  function resetPanelForQuestion() {
    var q = getCurQuestion();
    AI_ST.open = false;
    AI_ST.busy = false;
    AI_ST.msgs = [];
    AI_ST.turns = 0;
    AI_ST.qId = q ? q.id : null;

    var box = g('AIT_BOX');
    var btn = g('AIT_TOGGLE');
    if (box) box.classList.remove('on');
    if (btn) btn.classList.remove('on');
    if (g('AIT_ERR')) g('AIT_ERR').textContent = '';

    // 国語記述添削ボタンは記述系問題のときだけ表示
    var koBtn = g('AIT_KO_CHK');
    if (koBtn) {
      var showKo = !!(q && q.fmt !== 'choice' && (q.subject === '国語' || (Array.isArray(q.rubric) && q.rubric.length)));
      koBtn.style.display = showKo ? 'inline-block' : 'none';
    }
    renderMsgs();
    updateBadges();
  }

  function mountQuestionUI() {
    var pg1 = g('PG1');
    if (!pg1 || g('AIT_TOGGLE')) return;
    var ar = pg1.querySelector('.ar');
    var ha = g('HA');
    if (!ar || !ha) return;

    // 1. 「AI先生」トグルボタンを .ar に追加
    var tbtn = document.createElement('button');
    tbtn.id = 'AIT_TOGGLE';
    tbtn.type = 'button';
    tbtn.className = 'ait-btn';
    tbtn.innerHTML = '&#129302; AI先生';
    ar.appendChild(tbtn);

    // 2. チャットパネルを #HA の前に挿入
    var box = document.createElement('div');
    box.id = 'AIT_BOX';
    box.className = 'ait-box';
    box.innerHTML = ''
      + '<div class="ait-hd">'
      + '  <div class="ait-ttl">&#129302; AI先生（答えは教えずヒントを出すよ）</div>'
      + '  <div class="ait-stat" id="AIT_STAT"></div>'
      + '</div>'
      + '<div class="ait-chips">'
      + '  <button type="button" class="ait-chip" data-q="問題の意味がよくわかりません。やさしく言い換えて教えて。">問題の意味がわからない</button>'
      + '  <button type="button" class="ait-chip" data-q="どこから手をつければいいか、最初の一歩だけ教えて。">最初の一歩だけ教えて</button>'
      + '  <button type="button" class="ait-chip" data-q="途中まで考えたけど止まってしまいました。考え方のヒントを1つちょうだい。">ヒントをもう1つ</button>'
      + '  <button type="button" class="ait-chip" data-q="まちがえた理由がわかりません。どこに気をつければよかった？">なぜ×なの？</button>'
      + '  <button type="button" class="ait-chip ko" id="AIT_KO_CHK" style="display:none">&#9999;&#65039; 書いた記述をAIに添削してもらう</button>'
      + '</div>'
      + '<div class="ait-msgs" id="AIT_MSGS"></div>'
      + '<div class="ait-inrow">'
      + '  <textarea class="ait-inp" id="AIT_INP" rows="1" placeholder="質問を書いてみよう（例：線分図のかき方がわからない）"></textarea>'
      + '  <button type="button" class="ait-send" id="AIT_SEND">送る</button>'
      + '</div>'
      + '<div class="ait-err" id="AIT_ERR"></div>'
      + '<div class="ait-pro-area">'
      + '  <div class="ait-pro-lbl">'
      + '    <span>&#128274; じっくりAI（上位モデル・別途費用がかかります）</span>'
      + '    <span id="AIT_PRO_CNT"></span>'
      + '  </div>'
      + '  <div class="ait-pro-row">'
      + '    <button type="button" class="ait-pro-btn" id="AIT_ALT_BTN">&#128161; 別解をチェック</button>'
      + '    <button type="button" class="ait-pro-btn" id="AIT_IMG_BTN">&#128247; ノート写真で質問</button>'
      + '  </div>'
      + '</div>';

    ha.parentNode.insertBefore(box, ha);

    // イベント接続
    tbtn.addEventListener('click', function () {
      AI_ST.open = !AI_ST.open;
      box.classList.toggle('on', AI_ST.open);
      tbtn.classList.toggle('on', AI_ST.open);
      updateBadges();
    });

    var chips = box.querySelectorAll('.ait-chip[data-q]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        sendChat(this.getAttribute('data-q'), { mode: 'hint', tier: 'lite' });
      });
    }

    g('AIT_KO_CHK').addEventListener('click', function () {
      var ansTxt = getUserAnswerText();
      if (!ansTxt) {
        g('AIT_ERR').textContent = 'まず上の答えらんに自分の記述を書いてから押してね！';
        return;
      }
      sendChat('わたしの書いた答えを添削してください：\n「' + ansTxt + '」', { mode: 'kokugo_check', tier: 'lite' });
    });

    g('AIT_SEND').addEventListener('click', function () {
      var inp = g('AIT_INP');
      var txt = (inp.value || '').trim();
      if (!txt) return;
      inp.value = '';
      sendChat(txt, { mode: 'hint', tier: 'lite' });
    });

    // 上位AI①：別解チェック
    g('AIT_ALT_BTN').addEventListener('click', function () {
      openProWarning({
        title: 'じっくりAI：別解をチェック',
        desc: '解説とはちがう自分の解き方が論理的に正しいか、上位モデルでくわしく検証します。',
        needText: true,
        textPlaceholder: '自分の考えた解き方や途中の式を書いてね（例：全体から引かずに、2つに分けて計算して…）',
        okLabel: '費用がかかるのを理解してチェック',
        onConfirm: function (p) {
          sendChat('【別解のチェック依頼】\n' + p.text, { mode: 'alt_solution', tier: 'pro' });
        }
      });
    });

    // 上位AI②：ノート写真で質問
    g('AIT_IMG_BTN').addEventListener('click', function () {
      openProWarning({
        title: 'じっくりAI：ノート写真で質問',
        desc: 'ノートの途中式や図の写真を読み取って、どこでつまずいたかを上位モデルで確認します。',
        needImage: true,
        okLabel: '費用がかかるのを理解して写真を送る',
        onConfirm: function (p) {
          sendChat(p.text, {
            mode: 'photo_help',
            tier: 'pro',
            imageBase64: p.imageBase64,
            imageMime: p.imageMime
          });
        }
      });
    });

    // 既存の rnQ をラップして問題切替時にチャットをリセット
    if (typeof window.rnQ === 'function' && !window.rnQ._aitWrapped) {
      var origRnQ = window.rnQ;
      window.rnQ = function () {
        var r = origRnQ.apply(this, arguments);
        resetPanelForQuestion();
        return r;
      };
      window.rnQ._aitWrapped = true;
    }

    resetPanelForQuestion();
  }

  /* ---- 履歴画面（PG3）に「週1回の保護者レポート（上位AI）」を追加 ---- */
  function mountParentReportUI() {
    var pg3 = g('PG3');
    if (!pg3 || g('AIT_REP_CARD')) return;
    var card = document.createElement('div');
    card.id = 'AIT_REP_CARD';
    card.className = 'ait-rep-card';
    card.innerHTML = ''
      + '<div style="font-size:13px;font-weight:800;color:#8a4500;margin-bottom:4px">&#128203; 週1回の保護者向けAIレポート（上位モデル）</div>'
      + '<div style="font-size:12px;color:#6b6860;line-height:1.6;margin-bottom:8px">成績データと最近のAI質問ログから、今週の伸び・つまずき傾向・来週の声かけポイントをまとめます（別途費用がかかる上位モデルを使用）。</div>'
      + '<button type="button" class="ait-pro-btn" id="AIT_REP_BTN" style="width:100%">&#128274; 保護者レポートを作成する（費用確認あり）</button>'
      + '<div class="ait-err" id="AIT_REP_ERR"></div>'
      + '<div class="ait-rep-out" id="AIT_REP_OUT"></div>';

    pg3.insertBefore(card, pg3.firstChild);

    g('AIT_REP_BTN').addEventListener('click', function () {
      openProWarning({
        title: 'じっくりAI：週1回の保護者レポート',
        desc: '学習履歴とAI質問ログを上位モデルで分析して、保護者向けの週次レポートを作ります（週1回を目安にご利用ください）。',
        okLabel: '費用がかかるのを理解してレポート作成',
        onConfirm: function () {
          var btn = g('AIT_REP_BTN');
          var errEl = g('AIT_REP_ERR');
          var outEl = g('AIT_REP_OUT');
          btn.disabled = true;
          btn.textContent = 'レポートを作成中...';
          errEl.textContent = '';

          var st = (typeof window.ST2 !== 'undefined') ? window.ST2 : {};
          var hs = (typeof window.HS !== 'undefined' && Array.isArray(window.HS)) ? window.HS.slice(-15) : [];
          var wrCnt = (typeof window.wrCount === 'function') ? window.wrCount() : 0;
          var logs = loadLogs().slice(-20);

          var summaryText = [
            '【学習者プロフィール】学習者' + curProf() + '（小3・四谷大塚4年カリキュラム）',
            '【累計成績】' + JSON.stringify(st),
            '【現在の×復習リスト件数】' + wrCnt + '問',
            '【直近のセッション履歴】' + JSON.stringify(hs),
            '【1問ごとの記録の分析】' + (window.COACH ? window.COACH.text() : 'なし'),
            '【最近のAI質問ログ】' + (logs.length ? JSON.stringify(logs) : 'まだ質問ログはありません')
          ].join('\n');

          callTutorApi({
            mode: 'parent_report',
            tier: 'pro',
            confirmedPro: true,
            messages: [{ role: 'user', text: '以下の学習データから、今週の保護者向け学習レポートを作成してください。\n\n' + summaryText }]
          }, function (err, data) {
            btn.disabled = false;
            btn.textContent = '🔒 保護者レポートを作成する（費用確認あり）';
            if (err) {
              errEl.textContent = err;
              return;
            }
            bumpUsage('pro');
            outEl.textContent = data.reply;
            outEl.classList.add('on');
          });
        }
      });
    });
  }

  /* ---- 設定画面（PG4）に AI設定＆保護者ログ確認カードを追加 ---- */
  function renderCfgCard() {
    if (!g('AIT_CFG_CARD')) return;
    g('AIT_CFG_URL').value = AI_CFG.endpoint;
    g('AIT_CFG_PASS').value = AI_CFG.passcode;
    g('AIT_CFG_LMAX').value = String(AI_CFG.liteDailyMax);
    g('AIT_CFG_PMAX').value = String(AI_CFG.proDailyMax);
    g('AIT_CFG_PIN').checked = !!AI_CFG.proRequirePin;

    var u = loadUsage();
    g('AIT_CFG_USE').textContent = 'きょうの利用回数：通常AI ' + u.lite + ' / ' + AI_CFG.liteDailyMax + '回　｜　じっくりAI（上位） ' + u.pro + ' / ' + AI_CFG.proDailyMax + '回';

    var logs = loadLogs();
    var lb = g('AIT_LOG_LIST');
    if (lb) {
      if (!logs.length) {
        lb.textContent = 'まだAIへの質問記録はありません。';
      } else {
        var lines = [];
        for (var i = logs.length - 1; i >= Math.max(0, logs.length - 15); i--) {
          var x = logs[i];
          lines.push('[' + x.d + '] ' + (x.tier === 'pro' ? '★上位' : '通常') + ' ' + x.sub + '（' + x.unit + '）：' + x.q);
        }
        lb.textContent = lines.join('\n');
      }
    }
  }

  function mountSettingsUI() {
    var pg4 = g('PG4');
    if (!pg4 || g('AIT_CFG_CARD')) return;
    var card = document.createElement('div');
    card.id = 'AIT_CFG_CARD';
    card.className = 'card';
    card.innerHTML = ''
      + '<div class="lbl">&#129302; AI先生の設定（保護者用）</div>'
      + '<div id="AIT_CFG_USE" style="font-size:12px;color:#1a3a8f;font-weight:700;margin-bottom:8px"></div>'
      + '<div class="fr">'
      + '  <div class="fg"><label>AI中継サーバーURL</label><input id="AIT_CFG_URL" type="text" style="padding:8px;border:1px solid #ccc;border-radius:8px;font-size:13px;width:100%"></div>'
      + '</div>'
      + '<div class="fr">'
      + '  <div class="fg"><label>簡易合言葉（任意・サーバー側と一致）</label><input id="AIT_CFG_PASS" type="password" placeholder="未設定なら空欄" style="padding:8px;border:1px solid #ccc;border-radius:8px;font-size:13px;width:100%"></div>'
      + '</div>'
      + '<div class="fr">'
      + '  <div class="fg"><label>通常AI 1日上限</label><select id="AIT_CFG_LMAX"><option value="10">10回</option><option value="20">20回</option><option value="30">30回</option><option value="50">50回</option></select></div>'
      + '  <div class="fg"><label>じっくりAI（上位）1日上限</label><select id="AIT_CFG_PMAX"><option value="1">1回</option><option value="3">3回</option><option value="5">5回</option><option value="10">10回</option></select></div>'
      + '</div>'
      + '<div class="fr">'
      + '  <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">'
      + '    <input type="checkbox" id="AIT_CFG_PIN" style="width:18px;height:18px"> じっくりAI（上位）を使うとき保護者の4けた暗証番号を必須にする'
      + '  </label>'
      + '</div>'
      + '<button type="button" class="stbtn" id="AIT_CFG_SAVE" style="margin-bottom:10px">AI設定を保存</button>'
      + '<div style="font-size:12px;font-weight:700;color:#6b6860">お子さんの最近のAI質問ログ（直近15件）</div>'
      + '<div class="ait-log-box" id="AIT_LOG_LIST"></div>';

    // リセットカードの直前に挿入
    var cards = pg4.querySelectorAll('.card');
    var lastCard = cards.length ? cards[cards.length - 1] : null;
    if (lastCard) pg4.insertBefore(card, lastCard);
    else pg4.appendChild(card);

    g('AIT_CFG_SAVE').addEventListener('click', function () {
      var u = (g('AIT_CFG_URL').value || '').trim();
      if (u) AI_CFG.endpoint = u;
      AI_CFG.passcode = g('AIT_CFG_PASS').value || '';
      AI_CFG.liteDailyMax = parseInt(g('AIT_CFG_LMAX').value, 10) || 30;
      AI_CFG.proDailyMax = parseInt(g('AIT_CFG_PMAX').value, 10) || 3;
      AI_CFG.proRequirePin = !!g('AIT_CFG_PIN').checked;
      saveCfg();
      updateBadges();
      alert('AI先生の設定を保存しました');
    });

    // 設定画面を開くたびに最新ログを再描画
    if (typeof window.gS === 'function' && !window.gS._aitWrapped) {
      var origGS = window.gS;
      window.gS = function () {
        var r = origGS.apply(this, arguments);
        renderCfgCard();
        return r;
      };
      window.gS._aitWrapped = true;
    }

    renderCfgCard();
  }

  /* ---- 初期化 ---- */
  function init() {
    loadCfg();
    injectStyles();
    mountQuestionUI();
    mountParentReportUI();
    mountSettingsUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
