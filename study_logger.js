/* ===== 学習ログ自動送信（study_logger.js） =====
   index.html（中学受験）・eiken.html（英検）・kids_en.html（こども英語）・zukei.html（かんがえるパズル）で、本体のスクリプトのあと
   （ai_tutor.js・eiken_words.js よりもあと）に script タグ1行で読み込む。
   本体の関数を外から包んで記録するだけで、成績データ（localStorage の既存キー）には触れない。

   ・1回の学習＝1セッション（sid）。送るたびに「そこまでの累計」を送り、GAS は同じ sid の行を上書きする。
   ・送る時：結果画面（完了）／出題中にホーム・履歴・設定へ移った・終了ボタン（途中終了）／
            画面が隠れた・ページを離れた（sendBeacon、途中終了。続けて解けば後で上書きされる）
   ・送れなかった分は端末（slog_q）に残し、次にアプリを開いたとき・画面にもどったとき・1分ごとに送り直す。
   v3：ふつうの送信を JSONP（GAS の doGet）に変更。GAS から「受け取った」という返事が来たときだけ
       端末の未送信リストから消すので、届いていないのに消えることがない。
       画面が隠れた・ページを離れたときだけ sendBeacon（GAS の doPost）を使い、あとで JSONP で確かめ直す。
       設定画面（#PG4）に「学習ログの送信状態」カードを追加（iPad でも確認できる）。 */
(function(){
  'use strict';
  /* ===== 設定（GAS をデプロイしたら書きかえる） ===== */
  var SLOG_URL  = 'https://script.google.com/macros/s/AKfycbxx5tzk4-OxMRn0CrmcDDCrgaE5zI8azRFCUI9P2XUGgtb_xU3OoHZachU5QGA_CynWyg/exec';   // 例：'https://script.google.com/macros/s/xxxxxxxx/exec'
  /* 合言葉（GAS の PASSCODE と同じ文字列）は、このファイルには書かない。GitHub はだれでも見られるため。
     端末ごとに1回、画面で入れて localStorage の slog_pass に保存する（study_sync.js も同じものを使う。同期はされない） */
  var PKEY='slog_pass';
  function passGet(){try{return localStorage.getItem(PKEY)||'';}catch(e){return '';}}

  var VER='9', QKEY='slog_q', LKEY='slog_last', MAXW=30, MAXURL=7000;
  var APP=(/zukei\.html/i.test(location.pathname)||!!document.getElementById('KZAPP'))?'かんがえるパズル':(/kids_en\.html/i.test(location.pathname)||!!document.getElementById('KIDSAPP'))?'こども英語':(/eiken\.html/i.test(location.pathname)||!!document.getElementById('OM'))?'英検':'中学受験';
  var CUR=null;          // いまのセッション

  /* ---------- 小道具 ---------- */
  function pad(n){return ('0'+n).slice(-2);}
  function stamp(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());}
  function cut(s,n){s=String(s==null?'':s).replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n)+'…':s;}
  function uniq(a){var o=[];for(var i=0;i<a.length;i++)if(a[i]!==''&&a[i]!=null&&o.indexOf(a[i])<0)o.push(a[i]);return o;}
  function prof(){if(APP==='こども英語'||APP==='かんがえるパズル')return 3;var p=(typeof window.PROF==='number')?window.PROF:parseInt(localStorage.getItem('jprof')||'1',10);return p===2?2:1;}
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
    return {sid:s.sid,ts:Date.now(),prof:s.prof,app:APP,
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
  // 最後の送信の記録（診断カード用）
  function lastSet(o){try{var l=JSON.parse(localStorage.getItem(LKEY)||'{}')||{};for(var k in o)l[k]=o[k];localStorage.setItem(LKEY,JSON.stringify(l));}catch(e){}renderDiag();}
  function lastGet(){try{return JSON.parse(localStorage.getItem(LKEY)||'{}')||{};}catch(e){return {};}}
  // JSONP：<script> で GAS の doGet を呼び、返事（callback）を受け取る。CORS の制限を受けない
  var JN=0;
  function jsonp(params,cb){
    if(!SLOG_URL){cb(false,{error:'nourl'});return;}
    var name='__slog_cb'+(++JN)+'_'+Date.now(),done=false,el=document.createElement('script'),tm;
    function fin(ok,data){if(done)return;done=true;clearTimeout(tm);try{delete window[name];}catch(e){window[name]=undefined;}if(el.parentNode)el.parentNode.removeChild(el);cb(ok,data||{});}
    window[name]=function(data){fin(!!(data&&data.ok),data);};
    var qs=['cb='+name,'_='+Date.now()];for(var k in params)qs.push(k+'='+encodeURIComponent(params[k]));
    el.src=SLOG_URL+(SLOG_URL.indexOf('?')<0?'?':'&')+qs.join('&');
    el.onerror=function(){fin(false,{error:'network'});};
    tm=setTimeout(function(){fin(false,{error:'timeout'});},20000);
    (document.head||document.documentElement).appendChild(el);
  }
  // v4：まず fetch（返事を読む・Cookie を送らない）で送り、だめなら JSONP。
  // iPad の Safari は「サイト越えトラッキングを防ぐ」がオンだと JSONP（script タグ）が止められることがあるため。
  var HOW='';
  function call(params,cb){
    if(!SLOG_URL){cb(false,{error:'nourl'});return;}
    if(!window.fetch){HOW='JSONP';jsonp(params,cb);return;}
    var qs=['_='+Date.now()];for(var k in params)qs.push(k+'='+encodeURIComponent(params[k]));
    var url=SLOG_URL+(SLOG_URL.indexOf('?')<0?'?':'&')+qs.join('&'),ac=null,tm,done=false;
    try{ac=new AbortController();}catch(e){}
    tm=setTimeout(function(){if(ac)try{ac.abort();}catch(e){}},15000);
    var opt={method:'GET',credentials:'omit',cache:'no-store',redirect:'follow'};if(ac)opt.signal=ac.signal;
    fetch(url,opt).then(function(r){return r.json();}).then(function(d){
      clearTimeout(tm);if(done)return;done=true;HOW='fetch';cb(!!(d&&d.ok),d||{});
    }).catch(function(){
      clearTimeout(tm);if(done)return;done=true;HOW='JSONP';jsonp(params,cb);
    });
  }
  // URL が長くなりすぎないように、まちがいの文を短くしたり数を減らしたりする
  function packed(p){
    var q={};for(var k in p)q[k]=p[k];
    q.passcode=passGet();
    q.wrongs=(p.wrongs||[]).map(function(w){return cut(w,70);});
    var d=JSON.stringify(q);
    while(encodeURIComponent(d).length>MAXURL&&q.wrongs.length){q.wrongs.pop();d=JSON.stringify(q);}
    return d;
  }
  var BUSY={};
  function sendJsonp(p,done){
    if(!passGet()){needPass('nopass');if(done)done(false);return;}
    if(BUSY[p.sid]){if(done)done(false);return;}
    BUSY[p.sid]=1;
    call({action:'log',d:packed(p)},function(ok,data){
      delete BUSY[p.sid];
      if(ok){var q2=qLoad();if(q2[p.sid]&&q2[p.sid].ts<=p.ts){delete q2[p.sid];qSave(q2);}}
      lastSet({at:stamp(new Date()),mode:p.mode,status:p.status,total:p.total,how:'通常・'+HOW,ok:ok,err:ok?'':(data.error||'unknown')});
      if(ok)okPass();else if(data.error==='auth')needPass('auth');
      if(done)done(ok);
    });
  }
  function send(p,beacon){
    var q=qLoad();q[p.sid]=p;qSave(q);       // 先に端末へ保存。GAS の返事が来たら消す
    if(!SLOG_URL)return;
    if(!passGet()){needPass('nopass');return;}
    if(beacon){
      // ページを離れるときは JSONP の返事を待てないので sendBeacon。届いたかは次回 JSONP で確かめ直す
      var okb=false,bp={};for(var bk in p)bp[bk]=p[bk];bp.passcode=passGet();
      try{if(navigator.sendBeacon)okb=navigator.sendBeacon(SLOG_URL,new Blob([JSON.stringify(bp)],{type:'text/plain;charset=UTF-8'}));}catch(e){}
      lastSet({at:stamp(new Date()),mode:p.mode,status:p.status,total:p.total,how:'ページを離れるとき',ok:null,err:okb?'':'beacon'});
      return;
    }
    sendJsonp(p);
  }
  // 端末に残っている分を送り直す。60日より古いものは捨てる
  function flush(){
    var q=qLoad(),lim=Date.now()-60*864e5,ch=false;   // 合言葉を入れるまで待てるように、60日のこす
    for(var k in q){if(!q[k]||q[k].ts<lim){delete q[k];ch=true;}else if('passcode' in q[k]){delete q[k].passcode;ch=true;}}   // 古い版が残した合言葉も消す
    if(ch)qSave(q);
    renderDiag();
    if(!SLOG_URL)return;
    if(!passGet()){needPass('nopass');return;}
    var keys=Object.keys(q).filter(function(k){return !(CUR&&CUR.sid===k);});
    (function next(i){
      if(i>=keys.length){renderDiag();return;}
      var p=q[keys[i]];
      sendJsonp(p,function(){next(i+1);});
    })(0);
  }

  /* ---------- 合言葉を入れる画面（保護者用） ---------- */
  var NB=null;
  function okPass(){if(NB)NB.style.display='none';}
  function needPass(why){   // 合言葉がない・ちがうときだけ、画面の上に小さく出す
    try{
      if(!document.body)return;
      if(!NB){
        NB=document.createElement('button');NB.type='button';NB.id='SLOGNEED';
        NB.style.cssText='position:fixed;top:30px;left:50%;-webkit-transform:translateX(-50%);transform:translateX(-50%);z-index:9997;white-space:nowrap;font-size:12px;line-height:1.4;padding:5px 12px;border-radius:14px;border:1px solid #d9a0a0;background:#fff1f1;color:#8a2a2a;font-weight:700;font-family:inherit;cursor:pointer';
        NB.onclick=function(){passForm();};document.body.appendChild(NB);
      }
      NB.textContent='🔑 おうちの人へ：学習ログの合言葉'+(why==='auth'?'がちがいます':'を入れてください');NB.style.display='block';
    }catch(e){}
  }
  function passForm(){
    if(g('SLOGPF'))return;
    var o=document.createElement('div');o.id='SLOGPF';
    o.style.cssText='position:fixed;top:0;right:0;bottom:0;left:0;z-index:9999;background:rgba(0,0,0,.45);overflow:auto;padding:12vh 16px 16px';
    o.innerHTML='<div style="max-width:420px;margin:0 auto;background:#fff;color:#222;border-radius:14px;padding:18px 16px;font-size:14px;line-height:1.7">'
      +'<div style="font-size:17px;font-weight:700">🔑 学習ログの合言葉</div>'
      +'<div style="margin:4px 0 10px">おうちの人が入れてください。この端末では1回だけで、ほかのアプリ（英検など）にも使われます。</div>'
      +'<input id="SLOGPI" type="text" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false" placeholder="合言葉" style="width:100%;box-sizing:border-box;font-size:17px;padding:11px;border:1.5px solid #bbb;border-radius:9px;font-family:inherit">'
      +'<div id="SLOGPM" style="min-height:22px;margin:6px 0;font-weight:700"></div>'
      +'<div style="display:flex;gap:8px"><button type="button" id="SLOGPC" style="flex:1;padding:12px;border-radius:9px;border:1.5px solid #bbb;background:#fff;color:#444;font-size:15px;font-weight:700;font-family:inherit">とじる</button>'
      +'<button type="button" id="SLOGPO" style="flex:2;padding:12px;border-radius:9px;border:none;background:#2558c8;color:#fff;font-size:15px;font-weight:700;font-family:inherit">たしかめて保存</button></div></div>';
    document.body.appendChild(o);
    function shut(){if(o.parentNode)o.parentNode.removeChild(o);}
    g('SLOGPC').onclick=shut;
    g('SLOGPO').onclick=function(){
      var v=g('SLOGPI').value.replace(/[\s\u3000]/g,''),m=g('SLOGPM'),b=this;if(!v){m.textContent='合言葉を入れてください';return;}
      b.disabled=true;m.style.color='#555';m.textContent='確認中…';
      call({action:'ping',pass:v},function(ok,data){
        b.disabled=false;m.style.color='#b03030';
        if(!ok){m.textContent='確かめられませんでした。ネットにつながっているか見て、もう一度押してください。';return;}
        if(!data.auth){m.textContent='合言葉がちがいます';return;}
        try{localStorage.setItem(PKEY,v);}catch(e){}
        if(passGet()!==v){m.textContent='この端末に保存できませんでした';return;}
        m.style.color='#1d7a4a';m.textContent='✓ 保存しました';okPass();
        setTimeout(function(){shut();flush();try{if(window.SSYNC)window.SSYNC.pull();}catch(e){}},900);
      });
    };
    setTimeout(function(){try{g('SLOGPI').focus();}catch(e){}},50);
  }
  function qCount(){var n=0,q=qLoad();for(var k in q)if(!(CUR&&CUR.sid===k))n++;return n;}

  /* ---------- 診断カード（設定画面） ---------- */
  var ERR={nourl:'送信先URLが入っていません',network:'GASに届きません（ネット接続・URL・デプロイを確認）',timeout:'時間切れ（電波が弱い・GASが混んでいる）',auth:'合言葉がちがいます',nopass:'合言葉がまだ入っていません',beacon:'sendBeaconが使えませんでした',unknown:'原因不明のエラー'};
  function diagHtml(){
    var l=lastGet(),n=qCount(),res;
    if(!l.at)res='まだ送っていません';
    else if(l.ok===true)res='<span style="color:var(--gn)">✓ GASが受け取りました</span>';
    else if(l.ok===null)res='送信済み（届いたかは次に開いたとき確認）';
    else res='<span style="color:var(--rd)">✗ '+(ERR[l.err]||l.err)+'</span>';
    return '<div class="lbl">学習ログの送信状態</div>'
      +'<div style="font-size:13px;line-height:1.9">'
      +'バージョン：v'+VER+'（'+APP+'）<br>'
      +'送信先：'+(SLOG_URL?'設定ずみ（…'+SLOG_URL.slice(-12)+'）':'<span style="color:var(--rd)">未設定</span>')+'<br>'
      +'合言葉：'+(passGet()?'設定ずみ':'<span style="color:var(--rd)">まだ入っていません</span>')+'<br>'
      +'未送信：<b>'+n+'</b>件<br>'
      +'最後の送信：'+(l.at?l.at.slice(5,16)+'　'+(l.mode||'')+'（'+(l.status||'')+'・'+(l.total||0)+'問・'+(l.how||'')+'）':'－')+'<br>'
      +'結果：'+res+'</div>'
      +'<div id="SLOGT" style="font-size:13px;margin-top:6px;min-height:18px"></div>'
      +'<div style="display:flex;gap:8px;margin-top:8px">'
      +'<button type="button" id="SLOGPING" style="flex:1;padding:10px;border-radius:8px;border:1.5px solid var(--bl,#2558c8);background:#fff;color:var(--bl,#2558c8);font-weight:700;font-family:inherit">接続テスト</button>'
      +'<button type="button" id="SLOGFL" style="flex:1;padding:10px;border-radius:8px;border:none;background:var(--bl,#2558c8);color:#fff;font-weight:700;font-family:inherit">未送信を今すぐ送る</button></div>'
      +'<button type="button" id="SLOGPB" style="width:100%;margin-top:8px;padding:10px;border-radius:8px;border:1.5px solid #bbb;background:#fff;color:#444;font-weight:700;font-family:inherit">🔑 合言葉を'+(passGet()?'入れなおす':'入れる')+'</button>';
  }
  function renderDiag(){
    var pg=g(APP==='かんがえるパズル'?'PG2':'PG4');if(!pg)return;
    var c=g('SLOGCARD');
    if(!c){c=document.createElement('div');c.className='card';c.id='SLOGCARD';pg.appendChild(c);}
    c.innerHTML=diagHtml();
    g('SLOGPB').onclick=passForm;
    g('SLOGPING').onclick=function(){
      var t=g('SLOGT');if(!passGet()){t.textContent='先に合言葉を入れてください';return;}t.textContent='確認中…';
      call({action:'ping',pass:passGet()},function(ok,data){
        if(!g('SLOGT'))return;
        if(ok&&data.auth)g('SLOGT').innerHTML='<span style="color:var(--gn)">✓ GASとつながりました（合言葉もOK・'+HOW+'）</span>';
        else if(ok)g('SLOGT').innerHTML='<span style="color:var(--rd)">✗ つながりましたが、合言葉がちがいます</span>';
        else g('SLOGT').innerHTML='<span style="color:var(--rd)">✗ '+(ERR[data.error]||'つながりません')+'</span>';
      });
    };
    g('SLOGFL').onclick=function(){var t=g('SLOGT');t.textContent=qCount()?'送信中…':'未送信はありません';flush();};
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
    if(s.kind==='kd')return m.label||'こども英語';
    if(s.kind==='kz')return m.label||'かんがえるパズル';
    if(s.kind==='ew'){var st=uniq(qs.map(function(w){return (w.grade||'4')+'級 Stage'+(w.stage||1);}));return '単語スピード '+(st.length>2?st.slice(0,2).join('・')+' ほか':st.join('・'))+(m.course?'（'+m.course+'）':'');}
    var subs=uniq(qs.map(function(q){return q.subject;})),rg=rangeOf(qs);
    var sub=subs.length>=4?'全科目':subs.join('・');
    if(s.kind==='kj')return '漢字書き取り '+rg;
    if(s.kind==='ic')return '一問一答スピード（'+sub+' '+rg+'）';
    if(s.ref&&s.ref._yomi){var y=s.ref._yomi;return '長文「'+cut(y.t,30)+'」'+rg+(y.say?'・説明'+y.say:'');}   // 長文を紙で読む（yomi.js）
    return (m.gm?'組み分け対策 ':'')+(m.kjr?'漢字ランダム ':'')+sub+' '+rg;
  }
  function diffOf(s){
    if(s.kind==='ew'||s.kind==='kd')return '';
    if(s.kind==='kz')return uniq(qsOf(s).map(function(q){return q.st||'';})).join('／');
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

  if(APP==='かんがえるパズル'){
    // 下の子の かんがえるパズル（zukei.html が出す合図を受け取る。学習者は3）
    document.addEventListener('kid:judge',function(e){
      var d=e.detail||{};if(!d.sess||!d.item)return;
      var s=sess('kz',d.sess,{label:d.label||''});
      rec(s,d.index,{q:d.item,ok:!!d.ok,w:cut(d.item.en+'（'+(d.item.ja||'')+'）',100)});
    });
    document.addEventListener('kid:finish',function(e){
      var d=e.detail||{};if(CUR&&CUR.ref===d.sess)close(d.complete?'完了':'途中終了');
    });
    wrap('home',function(){close('途中終了');});
    wrap('parentShow',null,function(){renderDiag();});
  }else if(APP==='こども英語'){
    // 下の子の英語（kids_en.html が出す合図を受け取る）
    document.addEventListener('kid:judge',function(e){
      var d=e.detail||{};if(!d.sess||!d.item)return;
      var s=sess('kd',d.sess,{label:d.label||''});
      rec(s,d.index,{q:d.item,ok:!!d.ok,w:cut('えいご：'+d.item.en+'（'+(d.item.ja||'')+'）',100)});
    });
    document.addEventListener('kid:finish',function(e){
      var d=e.detail||{};if(CUR&&CUR.ref===d.sess)close(d.complete?'完了':'途中終了');
    });
  }else if(APP==='中学受験'){
    // 解き方みわけ（miwake.js が出す合図を受け取る）
    document.addEventListener('mw:judge',function(e){
      var d=e.detail||{};if(!d.sess||!d.item)return;
      var s=sess('kz',d.sess,{label:d.label||''});
      rec(s,d.index,{q:d.item,ok:!!d.ok,w:cut(d.item.en+'（'+(d.item.ja||'')+'）',100)});
    });
    document.addEventListener('mw:finish',function(e){
      var d=e.detail||{};if(CUR&&CUR.ref===d.sess)close(d.complete?'完了':'途中終了');
    });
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
    wrap('shP',function(n){if(n===0||n===3||n===4)close('途中終了');},function(n){if(n===4)renderDiag();});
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
    wrap('shP',function(n){if(n===0||n===3||n===4)close('途中終了');},function(n){if(n===4)renderDiag();});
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
    if(document.visibilityState==='visible')setTimeout(flush,1500);   // もどってきたら、残っている分を送り直す
  });
  window.addEventListener('pagehide',function(){
    if(CUR&&CUR.order.length)send(payload(CUR,'途中終了'),true);
  });

  // 起動時：前回送れなかった分を送り直す。開いているあいだも1分ごとに確認
  if(document.readyState==='complete')setTimeout(flush,3000);
  else window.addEventListener('load',function(){setTimeout(flush,3000);});
  setInterval(function(){if(qCount())flush();},60000);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',renderDiag);else renderDiag();

  // テスト・確認用（本番の動きには使わない）
  window.SLOG={ver:VER,_cur:function(){return CUR;},_queue:qLoad,_last:lastGet,_flush:flush,_need:needPass,_ok:okPass,_pass:passForm,_set:function(u,p){SLOG_URL=u;try{localStorage.setItem(PKEY,p||'');}catch(e){}}};
})();
