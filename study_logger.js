/* ===== 学習ログ自動送信（study_logger.js） =====
   index.html（中学受験）と eiken.html（英検）の両方で、本体のスクリプトのあと
   （ai_tutor.js・eiken_words.js よりもあと）に script タグ1行で読み込む。
   本体の関数を外から包んで記録するだけで、成績データ（localStorage の既存キー）には触れない。

   ・1回の学習＝1セッション（sid）。送るたびに「そこまでの累計」を送り、GAS は同じ sid の行を上書きする。
   ・送る時：結果画面（完了）／出題中にホーム・履歴・設定へ移った・終了ボタン（途中終了）／
            画面が隠れた・ページを離れた（sendBeacon、途中終了。続けて解けば後で上書きされる）
   ・送れなかった分は端末（slog_q）に残し、次にアプリを開いたときに送り直す。 */
(function(){
  'use strict';
  /* ===== 設定（GAS をデプロイしたら書きかえる） ===== */
  var SLOG_URL  = 'https://script.google.com/macros/s/AKfycbxx5tzk4-OxMRn0CrmcDDCrgaE5zI8azRFCUI9P2XUGgtb_xU3OoHZachU5QGA_CynWyg/exec';   // 例：'https://script.google.com/macros/s/xxxxxxxx/exec'
  var SLOG_PASS = 'ino-family0702';   // GAS の PASSCODE と同じ文字列

  var QKEY='slog_q', MAXW=30;
  var APP=/eiken\.html/i.test(location.pathname)||!!document.getElementById('OM')?'英検':'中学受験';
  var CUR=null;          // いまのセッション

  /* ---------- 小道具 ---------- */
  function pad(n){return ('0'+n).slice(-2);}
  function stamp(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());}
  function cut(s,n){s=String(s==null?'':s).replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n)+'…':s;}
  function uniq(a){var o=[];for(var i=0;i<a.length;i++)if(a[i]!==''&&a[i]!=null&&o.indexOf(a[i])<0)o.push(a[i]);return o;}
  function prof(){var p=(typeof window.PROF==='number')?window.PROF:parseInt(localStorage.getItem('jprof')||'1',10);return p===2?2:1;}
  function qLoad(){try{return JSON.parse(localStorage.getItem(QKEY)||'{}')||{};}catch(e){return {};}}
  function qSave(q){try{localStorage.setItem(QKEY,JSON.stringify(q));}catch(e){}}
  function newSid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}

  /* ---------- セッション ---------- */
  // ref：その回の問題リスト（配列）。同じ配列なら同じセッション
  function sess(kind,ref,mk){
    if(CUR&&CUR.ref===ref&&CUR.kind===kind)return CUR;
    if(CUR)close('途中終了');
    var now=new Date();
    CUR={sid:newSid(),kind:kind,ref:ref,start:now,items:{},order:[],prof:prof(),mk:mk||{}};
    return CUR;
  }
  function rec(s,key,item){if(!(key in s.items))s.order.push(key);s.items[key]=item;keep(s,'途中終了');}
  function payload(s,status){
    var tot=0,ok=0,w=[];
    for(var i=0;i<s.order.length;i++){var it=s.items[s.order[i]];tot++;if(it.ok)ok++;else if(w.length<MAXW)w.push(it.w);}
    var now=new Date();
    return {passcode:SLOG_PASS,sid:s.sid,ts:Date.now(),prof:s.prof,app:APP,
      mode:modeOf(s),diff:diffOf(s),status:status,total:tot,correct:ok,wrongs:w,
      date:stamp(s.start).slice(0,10),start:stamp(s.start),sec:Math.max(0,Math.round((now-s.start)/1000))};
  }
  // 端末に最新の状態を保存（まだ送らない）。アプリが急に落ちても次回送れる
  function keep(s,status){var q=qLoad();q[s.sid]=payload(s,status);qSave(q);}
  function close(status,beacon){
    var s=CUR;CUR=null;
    if(!s||!s.order.length)return;
    send(payload(s,status),beacon);
  }

  /* ---------- 送信 ---------- */
  function send(p,beacon){
    var q=qLoad();q[p.sid]=p;qSave(q);
    if(!SLOG_URL)return;
    var body=JSON.stringify(p);
    if(beacon&&navigator.sendBeacon){
      try{navigator.sendBeacon(SLOG_URL,new Blob([body],{type:'text/plain;charset=UTF-8'}));}catch(e){}
      return;   // 届いたか分からないので端末にも残しておく（上書き方式なので送り直しても重複しない）
    }
    try{
      fetch(SLOG_URL,{method:'POST',mode:'no-cors',keepalive:true,headers:{'Content-Type':'text/plain;charset=UTF-8'},body:body})
        .then(function(){var q2=qLoad();if(q2[p.sid]&&q2[p.sid].ts<=p.ts){delete q2[p.sid];qSave(q2);}})
        .catch(function(){});
    }catch(e){}
  }
  // 端末に残っている分を送り直す（開いたとき）。1週間より古いものは捨てる
  function flush(){
    var q=qLoad(),lim=Date.now()-7*864e5,ch=false;
    for(var k in q){if(!q[k]||q[k].ts<lim){delete q[k];ch=true;}}
    if(ch)qSave(q);
    if(!SLOG_URL)return;
    for(var k2 in q){if(CUR&&CUR.sid===k2)continue;var p=q[k2];p.passcode=SLOG_PASS;send(p,false);}
  }

  /* ---------- 表示用の文字（モード・難易度・まちがい） ---------- */
  var SER={'上':'4年上','下':'4年下','5上':'5年上','5下':'5年下','特訓':'特訓','模試':'模試'};
  var DORD=['基本','標準','S入門','S中堅','S上位','S最難','特訓'];
  function kaiLbl(sr,k){try{if(typeof window.lblKai==='function')return window.lblKai(sr,k);}catch(e){}return '第'+k+'回';}
  function kaiList(sr,ks){
    ks=uniq(ks).sort(function(a,b){return a-b;});
    if(sr==='特訓'||sr==='模試'){var l=ks.map(function(k){return kaiLbl(sr,k);});return l.length>3?l.slice(0,3).join('・')+' ほか':l.join('・');}
    if(ks.length===1)return '第'+ks[0]+'回';
    var seq=true;for(var i=1;i<ks.length;i++)if(ks[i]!==ks[i-1]+1)seq=false;
    if(ks.length<=3)return '第'+ks.join('・')+'回';
    return seq?('第'+ks[0]+'〜'+ks[ks.length-1]+'回'):('全'+ks.length+'回分');
  }
  function rangeOf(qs){  // 「4年下 第12・13回」
    var by={},ord=[];
    qs.forEach(function(q){var s=q.series||'';if(!by[s]){by[s]=[];ord.push(s);}by[s].push(q.kai);});
    return ord.map(function(s){return ((SER[s]||s)+' '+kaiList(s,by[s])).trim();}).join('／');
  }
  function qsOf(s){return s.order.map(function(k){return s.items[k].q;}).filter(Boolean);}
  function modeOf(s){
    var m=s.mk,qs=qsOf(s);
    if(s.kind==='ek'||s.kind==='el')return m.label||'英検';
    if(s.kind==='ew'){var st=uniq(qs.map(function(w){return (w.grade||'4')+'級 Stage'+(w.stage||1);}));return '単語スピード '+(st.length>2?st.slice(0,2).join('・')+' ほか':st.join('・'))+(m.course?'（'+m.course+'）':'');}
    var subs=uniq(qs.map(function(q){return q.subject;})),rg=rangeOf(qs);
    var sub=subs.length>=4?'全科目':subs.join('・');
    if(s.kind==='kj')return '漢字書き取り '+rg;
    if(s.kind==='ic')return '一問一答スピード（'+sub+' '+rg+'）';
    return (m.gm?'組み分け対策 ':'')+(m.kjr?'漢字ランダム ':'')+sub+' '+rg;
  }
  function diffOf(s){
    if(s.kind==='ew')return '';
    var d=uniq(qsOf(s).map(function(q){return q.diff||'';}));
    d.sort(function(a,b){var ia=DORD.indexOf(a),ib=DORD.indexOf(b);return (ia<0?99:ia)-(ib<0?99:ib);});
    return d.join('・');
  }
  var LB=['ア','イ','ウ','エ','オ','カ','キ','ク','ケ','コ'];
  function ansText(q){
    var a=String(q.answer==null?'':q.answer);
    if(q.fmt==='choice'&&q.choices&&q.choices.length&&/^[アイウエオカキクケコ]$/.test(a.charAt(0))&&a.length<=2){
      var i=LB.indexOf(a.charAt(0)),c=q.choices[i]||'';c=String(c).replace(/^[アイウエオカキクケコ][.．]\s*/,'');
      return a.charAt(0)+'. '+c;
    }
    return a;
  }
  function wJuken(q,head){
    var tag=q.subject+' ('+((SER[q.series]||q.series||'')+' '+kaiLbl(q.series,q.kai)).trim()+(q.diff?'・'+q.diff:'')+')';
    return cut(tag+' '+(head?head+'：':'')+cut(q.question||q.unit||'',40)+'（正解：'+cut(ansText(q),24)+'）',120);
  }

  /* ---------- 本体の関数を包む ---------- */
  function wrap(name,before,after){
    var o=window[name];if(typeof o!=='function')return false;
    window[name]=function(){
      var a=arguments,r;
      try{if(before)before.apply(this,a);}catch(e){}
      r=o.apply(this,a);
      try{if(after)after.apply(this,a);}catch(e){}
      return r;
    };
    return true;
  }
  function g(id){return document.getElementById(id);}
  function chk(id){var e=g(id);return !!(e&&e.checked);}

  if(APP==='中学受験'){
    // 通常問題・特訓・模試・組み分け・漢字ランダム（書き取りなし）
    wrap('finRes',null,function(ok){
      var SE=window.SE,q=SE&&SE.qs&&SE.qs[SE.idx];if(!q)return;
      var s=sess('q',SE.qs,{gm:chk('FGM'),kjr:chk('FKJ')});
      rec(s,SE.idx,{q:q,ok:!!ok,w:wJuken(q)});
    });
    wrap('flipCorrect',null,function(){   // ×→○の取り消し
      var SE=window.SE;if(!CUR||!SE||CUR.ref!==SE.qs)return;
      var it=CUR.items[SE.idx];if(it&&SE.res[SE.idx]===true){it.ok=true;keep(CUR,'途中終了');}
    });
    wrap('shR',function(){var SE=window.SE;if(CUR&&SE&&CUR.ref===SE.qs)close('完了');});
    // 漢字書き取り（kjNext の中で kjFinish が呼ばれるので、先に記録する）
    wrap('kjNext',function(ok){
      var KJ=window.KJ,q=KJ&&KJ.qs&&KJ.qs[KJ.i];if(!q)return;
      var s=sess('kj',KJ.qs);rec(s,KJ.i,{q:q,ok:!!ok,w:wJuken(q)});
    });
    wrap('kjFinish',function(){var KJ=window.KJ;if(CUR&&KJ&&CUR.ref===KJ.qs)close(KJ.i>=KJ.qs.length?'完了':'途中終了');});
    // 一問一答スピード
    wrap('icNext',function(ok){
      var IC=window.IC,q=IC&&IC.qs&&IC.qs[IC.i];if(!q)return;
      var s=sess('ic',IC.qs);rec(s,IC.i,{q:q,ok:!!ok,w:wJuken(q)});
    });
    wrap('icFinish',function(){var IC=window.IC;if(CUR&&IC&&CUR.ref===IC.qs)close(IC.i>=IC.qs.length?'完了':'途中終了');});
    // ホーム（0）・履歴（3）・設定（4）へ移ったら途中終了
    wrap('shP',function(n){if(n===0||n===3||n===4)close('途中終了');});
  }else{
    var CATN={vocab:'単語・熟語',reorder:'並べ替え',dialogue:'会話応答'};
    wrap('finish',null,function(q,ok){
      var SE=window.SE;if(!q||!SE)return;
      var md=window.MODE,cn=window.CNT,gr=window.GRADE||'4';
      var lbl=gr+'級 '+(md==='mix'?'ミックス':(CATN[md]||md||''))+(cn==='rev'?'（復習）':cn==='grad'?'（卒業チャレンジ）':'');
      var s=sess('ek',SE.qs,{label:lbl});
      var txt=(q.grade||'4')+'級 '+(CATN[q.cat]||q.cat)+' ('+[q.topic,q.diff].filter(Boolean).join('・')+')：'+cut(q.tts||q.question||'',50);
      rec(s,SE.idx,{q:q,ok:!!ok,w:cut(txt,120)});
    });
    wrap('showResult',function(){var SE=window.SE;if(CUR&&SE&&CUR.ref===SE.qs)close('完了');});
    // リスニング（1問ずつ。答えたらすぐ「完了」で送る）
    wrap('lsJudge',null,function(q,ok){
      var LS=window.LS;if(!q||!LS)return;
      var s=sess('el',LS.ref,{label:(q.grade||'4')+'級 リスニング'});
      rec(s,0,{q:q,ok:!!ok,w:cut((q.grade||'4')+'級 リスニング ('+(q.topic||'')+')：'+cut(q.lines[0][1],40)+' → '+q.answer,120)});
      close('完了');
    });
    wrap('shP',function(n){if(n===0||n===3||n===4)close('途中終了');});
    // 単語スピード（eiken_words.js が出す合図を受け取る）
    document.addEventListener('ekw:judge',function(e){
      var d=e.detail||{};if(!d.sess||!d.word)return;
      var c={'10':'10語','20':'20語','wr':'苦手だけ'}[d.course]||'';
      var s=sess('ew',d.sess,{course:c});
      rec(s,d.index,{q:d.word,ok:!!d.ok,w:cut('単語：'+d.word.en+'（'+d.word.ja+'）',100)});
    });
    document.addEventListener('ekw:finish',function(e){
      var d=e.detail||{};if(CUR&&CUR.ref===d.sess)close(d.complete?'完了':'途中終了');
    });
  }

  /* ---------- 画面が隠れた・ページを離れた ---------- */
  // 隠れたときは「ここまで」を送るだけでセッションは続ける（続けて解けば同じ行が上書きされる）
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='hidden'&&CUR&&CUR.order.length)send(payload(CUR,'途中終了'),true);
  });
  window.addEventListener('pagehide',function(){
    if(CUR&&CUR.order.length)send(payload(CUR,'途中終了'),true);
  });

  // 起動時：前回送れなかった分を送り直す
  if(document.readyState==='complete')setTimeout(flush,3000);
  else window.addEventListener('load',function(){setTimeout(flush,3000);});

  // テスト・確認用（本番の動きには使わない）
  window.SLOG={_cur:function(){return CUR;},_queue:qLoad,_flush:flush,_set:function(u,p){SLOG_URL=u;SLOG_PASS=p||'';}};
})();
