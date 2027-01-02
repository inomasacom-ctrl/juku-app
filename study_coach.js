/* ===== 学習の記録とアドバイス（study_coach.js） =====
   index.html と honban.html で、study_logger.js のあと・study_sync.js の前に1行で読み込む。本体のコード・既存の保存キーは変えない。
   ・1問ごとに、時間・まちがえた答え・まちがえた理由（1タップ）を記録する。保存キー：jcl3_{学習者}（同期にも自動で入る）
   ・ホームに「今日気をつけること」を1つ、履歴に「学習の分析（4週間）」を出す
   ・ホームの「弱点から出題」を、最近の記録と×の残りから自動で作る（本体の WK・rnW を置きかえる）
   ・同じ種類のまちがいが3回以上たまるまで、決めつけたアドバイスは出さない
   ・本体で使っている関数の名前：renderRes / flipCorrect / icNext / kjNext / shP / setProf / rnW / pW / rstA、honban.html の saveAll */
/* === COACH_CORE ここから（study_coach.js と study_coach_gas.gs で同じ中身。片方を直したら両方直す） === */
/* 記録 L：{v:1, u:[[科目,巻,回,単元]…], e:[[時刻(秒),問題id,uの番号,難易度,○1/×0,かかった秒,目安秒,理由,答え,種類]…],
           a:{'日付':{uの番号:[数,言えた数]}}, p:{uの番号:[要点…]}, k:[[科目,ことば,忘れた回数]…]}
   理由：0なし 1計算・うっかり 2読みまちがい 3解き方が浮かばない 4知らなかった 5時間切れ
   種類：0ふつうの出題 1本番練習 2本番練習の空欄 */
function coachAnalyze(L, nowSec, days) {
  var MIN = 3, from = nowSec - days * 86400, U = {}, S = {}, seen = {}, i, e, k;
  var R = { n: 0, ok: 0, untagged: 0, wrongMain: 0, items: [], good: [], units: [], subj: S, blank: 0, k: (L && L.k) || [] };
  if (!L || !L.e) return R;
  function slow(x) { return x[6] > 0 && x[5] > x[6] && x[5] <= x[6] * 5; }   /* 目安の5倍をこえたら、席をはなれたとみて数えない */
  function unit(ui) {
    var d = L.u[ui]; if (!d) return null;
    var key = d[0] + '|' + d[3];
    if (!U[key]) U[key] = { sub: d[0], unit: d[3], n: 0, ok: 0, w: 0, slowOk: 0, r: [0, 0, 0, 0, 0, 0], last: [], kn: 0, kok: 0, pts: [], ks: {} };
    var kk = d[1] + '|' + d[2]; U[key].ks[kk] = (U[key].ks[kk] || 0) + 1;
    return U[key];
  }
  function sub(s) { if (!S[s]) S[s] = { n: 0, ok: 0, w: 0, r: [0, 0, 0, 0, 0, 0], fast: 0 }; return S[s]; }
  for (i = 0; i < L.e.length; i++) {
    e = L.e[i]; if (e[0] < from || e[0] > nowSec + 86400) continue;
    var u = unit(e[2]); if (!u) continue;
    var s = sub(u.sub), day = Math.floor((e[0] + 32400) / 86400), dk = e[1] + '|' + day + '|' + e[4];
    R.n++; s.n++; u.n++;
    if (e[4]) { R.ok++; s.ok++; u.ok++; }
    if (e[9] === 2) R.blank++;
    u.last.push(e[4] && !slow(e) ? 1 : 0);
    if (seen[dk]) continue;   /* 同じ日に同じ問題を何度もまちがえても1回と数える */
    seen[dk] = 1;
    if (e[4]) { if (slow(e)) u.slowOk++; continue; }
    u.w++; s.w++; u.r[e[7] || 0]++; s.r[e[7] || 0]++;
    if (!e[9]) { R.wrongMain++; if (!e[7]) R.untagged++; }
    if (e[9] !== 2 && e[6] > 0 && e[5] < e[6] * 0.25 && e[7] !== 4) s.fast++;
  }
  var a = L.a || {}, d0 = new Date((from + 32400) * 1000).toISOString().slice(0, 10);
  for (k in a) if (k >= d0) for (i in a[k]) { var ku = unit(+i); if (ku) { ku.kn += a[k][i][0]; ku.kok += a[k][i][1]; } }
  if (L.p) for (k in L.p) { var pu = L.u[+k] && U[L.u[+k][0] + '|' + L.u[+k][3]]; if (pu) pu.pts = pu.pts.concat(L.p[k]).slice(0, 3); }
  function add(type, w, s2, un, cnt, child, parent, pts) { R.items.push({ type: type, score: w * cnt, sub: s2, unit: un, cnt: cnt, child: child, parent: parent, pts: pts || [] }); }
  for (k in U) {
    var x = U[k], q = '「' + x.unit + '」', l3 = x.last.slice(-3), good3 = l3.length === 3 && l3[0] + l3[1] + l3[2] === 3;
    var ev = x.sub + q + '：' + x.n + '問中' + (x.n - x.ok) + '問まちがい';
    R.units.push(x);
    if (good3) { if (x.w >= 2) R.good.push({ sub: x.sub, unit: x.unit }); continue; }   /* 直近3問がつづけて時間内に正解なら、よくなったとみる */
    if (x.r[3] >= MIN) add('concept', 5, x.sub, x.unit, x.r[3], x.sub + q + 'は、いきなり計算しないで「まず何を求める？」を声に出してから始めよう。',
      ev + '。理由は「解き方が浮かばない」が' + x.r[3] + '回。数をこなすより、例題か解説に一度もどって、解き方の順番を自分の言葉で説明できるか確かめるのが先です。', x.pts);
    if (x.r[4] >= MIN) add('know', 4, x.sub, x.unit, x.r[4], x.sub + q + 'は、覚えなおせばすぐ取れるよ。答えの下の📌を声に出して読もう。',
      ev + '。理由は「知らなかった」が' + x.r[4] + '回。考える力ではなく知識の不足なので、下の要点を覚えなおすのが近道です。', x.pts);
    if (x.slowOk >= MIN) add('slow', 3, x.sub, x.unit, x.slowOk, x.sub + q + 'は、もう解けているよ！ 今日は目安の時間の中で解いてみよう。',
      x.sub + q + '：正解しても目安の時間をこえたものが' + x.slowOk + '問。解き方は分かっているので、むずかしい問題より、基本・標準を時間内に解く練習が合っています。', []);
    if (x.w >= 4 && x.r[3] < MIN && x.r[4] < MIN && x.w * 2 >= x.n) add('misc', 2, x.sub, x.unit, x.w, x.sub + q + 'で まちがいが多いよ。まちがえたら、理由のボタンを押してね。',
      ev + '。理由のかたよりはまだはっきりしません。', x.pts);
  }
  for (k in S) {
    var y = S[k], miss = (k === '算数' || k === '理科') ? '計算ミス' : 'うっかりミス';
    if (y.r[1] >= MIN) add('calc', 3, k, '', y.r[1], k + 'は、答えを書く前に、式と計算を1行ずつ見なおそう。',
      k + '：' + miss + 'が' + y.r[1] + '回。解き方は合っているので、筆算をそろえて書くことと、答えを出したあとの見直しで取り返せます。');
    if (y.r[2] >= MIN) add('read', 3, k, '', y.r[2], k + 'は、解く前に「何を答えるか」に線を引こう。',
      k + '：問題の読みまちがいが' + y.r[2] + '回。「何を・どの形で答えるか」（単位、長い方から、記号で など）に線を引く習慣が効きます。');
    if (y.r[5] >= MIN) add('time', 3, k, '', y.r[5], k + 'は、止まったら印をつけて、次の問題へ進もう。',
      k + '：時間切れ・空欄が' + y.r[5] + '回。方針が立たない問題を飛ばす練習（本番練習）が合っています。');
    if (y.fast >= MIN) add('fast', 3, k, '', y.fast, k + 'は、答える前に、もう一度問題文を読もう。',
      k + '：とても速く答えてまちがえたものが' + y.fast + '問（目安の4分の1より短い時間）。急いで答えているか、考えずに答えている可能性があります。');
  }
  R.items.sort(function (p, q2) { return q2.score - p.score; });
  R.units.sort(function (p, q2) { return (q2.w * 2 + q2.slowOk) - (p.w * 2 + p.slowOk); });
  return R;
}
/* === COACH_CORE ここまで === */
(function(){
  'use strict';
  var VER='4',MAXE=800,DAYS=28,LVL=['基本','標準','S入門','S中堅','S上位','S最難','特訓'],L=null,LP=0;
  function g(i){return document.getElementById(i);}
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function cut(s,n){s=String(s==null?'':s).replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n)+'…':s;}
  function now(){return Math.floor(Date.now()/1000);}
  function day(t){return new Date((t+32400)*1000).toISOString().slice(0,10);}
  function P(){return window.PROF===2?2:1;}
  function load(){
    LP=P();try{L=JSON.parse(localStorage.getItem('jcl3_'+LP)||'null');}catch(e){L=null;}
    if(!L||L.v!==1||!L.e)L={v:1,u:[],e:[],a:{},p:{},k:[]};
    return L;
  }
  function cur(){return L&&LP===P()?L:load();}
  function save(){
    if(L.e.length>MAXE)L.e=L.e.slice(-MAXE);
    var lim=day(now()-40*86400);for(var d in L.a)if(d<lim)delete L.a[d];
    try{L.k=lapses();}catch(e){}
    try{localStorage.setItem('jcl3_'+LP,JSON.stringify(L));}catch(e){}
  }
  function ui(q){
    var a=[q.subject,q.series,q.kai,q.unit||''];
    for(var i=0;i<L.u.length;i++){var x=L.u[i];if(x[0]===a[0]&&x[1]===a[1]&&x[2]===a[2]&&x[3]===a[3])return i;}
    L.u.push(a);return L.u.length-1;
  }
  function point(q,i){
    if(!q.point)return;var p=cut(q.point,60),a=L.p[i]||[],j=a.indexOf(p);if(j>=0)a.splice(j,1);a.unshift(p);L.p[i]=a.slice(0,3);
  }
  /* 何度も忘れている知識（今日の復習の「言えなかった」が2回以上） */
  function lapses(){
    var S=window.SR,M=window.AQID,a=[];if(!S||!M)return (L&&L.k)||[];
    for(var id in S)if(S[id]&&S[id].l>=2&&(S[id].b||0)<3&&M[id])a.push([M[id].subject,cut(M[id].answer,16),S[id].l]);
    a.sort(function(x,y){return y[2]-x[2];});return a.slice(0,10);
  }
  function answerText(q){
    var S=window.SE;
    if(q.fmt==='choice'){var c=q.choices||[];for(var i=0;i<c.length;i++)if(String(c[i]).charAt(0)===S.sel)return cut(c[i],24);return S.sel||'';}
    if(S.subs){var t=[];for(var j=0;j<S.subs.length;j++){var e=g('TA'+S.subs[j].n);if(e)t.push('('+S.subs[j].n+')'+e.value);}return cut(t.join(' '),24);}
    var a=g('TA0');return a?cut(a.value,24):'';
  }
  function push(q,ok,used,tgt,r,ans,kind){
    cur();var i=ui(q);
    L.e.push([now(),q.id,i,LVL.indexOf(q.diff),ok?1:0,Math.max(0,Math.round(used||0)),Math.round(tgt||0),r||0,ok?'':cut(ans,24),kind||0]);
    if(q._var!==undefined)L.e[L.e.length-1].push(q._var);   /* 11番目：数値ちがいの番号（次は別の版を出すため） */
    if(!ok)point(q,i);
    save();return L.e[L.e.length-1];
  }
  /* 記録を読み直していても、同じ記録を直せるように、時刻と問題idでさがす */
  function fix(me,f){var e=cur().e;for(var i=e.length-1;i>=0;i--)if(e[i][0]===me[0]&&e[i][1]===me[1]){f(e[i]);save();return;}}
  window.addEventListener('pageshow',function(e){if(e.persisted)L=null;});
  window.addEventListener('storage',function(e){if(!e.key||/^jcl3_/.test(e.key))L=null;});
  function wrap(n,f){var o=window[n];if(typeof o!=='function')return;window[n]=f(o);}
  function safe(f){try{f();}catch(e){if(window.console)console.log('coach',e);}}

  /* ---------- ふつうの出題 ---------- */
  var LAST=null,FLIP=false;
  function reasons(sub){return [[1,(sub==='算数'||sub==='理科')?'計算ミス':'うっかりミス'],[2,'読みまちがい'],[3,'解き方が浮かばない'],[4,'知らなかった'],[5,'時間切れ']];}
  function chips(q){
    var ra=g('RA'),nx=g('FLIP')||g('NX');if(!ra||!nx)return;
    var b=document.createElement('div');b.id='COWHY';b.style.cssText='background:#fff8e6;border:1px solid #f0d9a0;border-radius:10px;padding:10px 12px;margin-bottom:10px';
    var h='<div style="font-size:14px;font-weight:700;color:#7a5b00;margin-bottom:6px">どうしてまちがえた？（1つえらぼう）</div><div style="display:flex;flex-wrap:wrap;gap:6px">';
    reasons(q.subject).forEach(function(r){h+='<button type="button" data-r="'+r[0]+'" style="padding:9px 12px;border:1.5px solid #e0c98a;border-radius:18px;background:#fff;color:#5a4a1a;font-size:14px;font-weight:700;font-family:inherit;cursor:pointer">'+r[1]+'</button>';});
    b.innerHTML=h+'</div>';
    nx.parentNode.insertBefore(b,nx);
    var me=LAST;
    [].forEach.call(b.querySelectorAll('button'),function(x){x.onclick=function(){
      fix(me,function(e){e[7]=+x.getAttribute('data-r');});
      [].forEach.call(b.querySelectorAll('button'),function(y){var on=y===x;y.style.background=on?'#f5a623':'#fff';y.style.color=on?'#fff':'#5a4a1a';});
    };});
  }
  wrap('flipCorrect',function(o){return function(){FLIP=true;try{return o.apply(this,arguments);}finally{FLIP=false;}};});
  wrap('renderRes',function(o){return function(ok){
    var q=null,ans='';safe(function(){q=SE.qs[SE.idx];ans=answerText(q);});
    var r=o.apply(this,arguments);
    safe(function(){
      if(!q)return;
      if(FLIP){if(LAST)fix(LAST,function(e){e[4]=1;e[7]=0;e[8]='';});return;}
      LAST=push(q,ok,SE.tuse,(SE.qs&&SE.qs._yomi)?0:SE.ttgt,SE.tx?5:0,ans,0);   /* 紙で解いた長文は目安の時間を0にする（速い・遅いの判定に使わない） */
      if(!ok&&!SE.tx)chips(q);
    });
    return r;
  };});

  /* ---------- 一問一答・漢字（単元ごとの数だけ） ---------- */
  function tally(q,ok){if(!q)return;cur();var i=ui(q),d=day(now()),a=L.a[d]=L.a[d]||{},x=a[i]=a[i]||[0,0];x[0]++;if(ok)x[1]++;save();}
  wrap('icNext',function(o){return function(ok){var q=null;safe(function(){q=IC.qs[IC.i];});var r=o.apply(this,arguments);safe(function(){tally(q,ok);});return r;};});
  wrap('kjNext',function(o){return function(ok){var q=null;safe(function(){q=KJ.qs[KJ.i];});var r=o.apply(this,arguments);safe(function(){tally(q,ok);});return r;};});

  /* ---------- 本番練習（honban.html） ---------- */
  wrap('saveAll',function(o){return function(){
    var h=window.H,first=h&&!h.saved,r=o.apply(this,arguments);
    if(first)safe(function(){h.items.forEach(function(it){var b=it.r==='b';push(it.q,it.r==='o',it.t,window.wSec?wSec(it.q):0,b?5:0,b?'':(window.myAns?myAns(it):''),b?2:1);});});
    return r;
  };});

  /* ---------- 合格して休む問題（ふつうの出題と本番練習で使う） ----------
     3＝別の日に2回続けて正解（30日休み） 1＝今日もう正解した 2＝7日以内に正解した（後ろへ）。まちがえたら消えて、また出る。
     算数は、目安の時間をこえた正解を「2回」に数えない。長文は題ごと（半分以上の設問を解いた日が2日あれば休み） */
  var REST=30,RECENT=7;
  function restMap(){
    var e=cur().e,t=now(),td=day(t),by={},M={},pg={},i,k,j,Q=window.AQID||{};
    for(i=e.length-1;i>=0;i--){
      k=e[i][1];(by[k]=by[k]||[]).push(e[i]);
      var q=Q[k];if(q&&q.passage_id&&t-e[i][0]<REST*86400){var g1=pg[q.passage_id]=pg[q.passage_id]||{},d1=day(e[i][0]);(g1[d1]=g1[d1]||{})[k]=1;}
    }
    for(k in by){
      var a=by[k],ds=[];if(!a[0][4]||(Q[k]&&Q[k].passage_id))continue;
      var ma=(L.u[a[0][2]]||[])[0]==='算数';
      for(j=0;j<a.length&&a[j][4];j++){if(ma&&a[j][6]>0&&a[j][5]>a[j][6])continue;var d=day(a[j][0]);if(ds.indexOf(d)<0)ds.push(d);}
      var age=(t-a[0][0])/86400;
      if(ds.length>=2&&age<REST)M[k]=3;else if(day(a[0][0])===td)M[k]=1;else if(age<RECENT)M[k]=2;
    }
    var ps=false;for(k in pg){ps=true;break;}
    if(ps){
      var G={},A=window.AQ||[];for(i=0;i<A.length;i++)if(A[i].passage_id&&pg[A[i].passage_id])(G[A[i].passage_id]=G[A[i].passage_id]||[]).push(A[i].id);
      for(k in G){var n=0,last='';for(var d2 in pg[k]){var c2=0;for(var x in pg[k][d2])c2++;if(c2*2>=G[k].length){n++;if(d2>last)last=d2;}}
        var st=n>=2?3:(last===td?1:(last&&last>=day(t-RECENT*86400)?2:0));
        if(st)for(j=0;j<G[k].length;j++)M[G[k][j]]=st;}
    }
    return M;
  }
  /* その問題で使った数値ちがいの番号（新しい順） */
  function usedVars(id){var e=cur().e,a=[];for(var i=e.length-1;i>=0;i--)if(e[i][1]===id&&e[i].length>10&&a.indexOf(e[i][10])<0)a.push(e[i][10]);return a;}
  /* 同じ日に同じ問題を何度正解しても、1回と数える（くり返しで弱点が消えたように見えるのを防ぐ） */
  function uniqL(){
    var c0=cur(),s={},o={},k,i,e;for(k in c0)o[k]=c0[k];o.e=[];
    for(i=0;i<c0.e.length;i++){e=c0.e[i];if(e[4]){var key=e[1]+'|'+day(e[0]);if(s[key])continue;s[key]=1;}o.e.push(e);}
    return o;
  }
  function analyze(){return coachAnalyze(uniqL(),now(),DAYS);}

  /* ---------- 弱点リスト ---------- */
  var COL={'算数':'#85B7EB','国語':'#ED93B1','社会':'#EF9F27','理科':'#97C459'};
  function weak(){
    var R=analyze(),U={},id;
    function get(s,u){var k=s+'|'+u;return U[k]||(U[k]={s:s,t:u,x:0,n:0,ok:0,w:0,sl:0,ks:{}});}
    for(id in (window.WR||{})){var q=(window.AQID||{})[id];if(!q||!SERNM[q.series])continue;var a=get(q.subject,q.unit);a.x++;var kk=q.series+'|'+q.kai;a.ks[kk]=(a.ks[kk]||0)+1;}
    R.units.forEach(function(x){var ks={};for(var k in x.ks)if(SERNM[k.split('|')[0]])ks[k]=x.ks[k];if(!Object.keys(ks).length)return;
      var a=get(x.sub,x.unit);a.n=x.n+x.kn;a.ok=x.ok+x.kok;a.w=x.w+(x.kn-x.kok);a.sl=x.slowOk;for(var k2 in ks)a.ks[k2]=(a.ks[k2]||0)+ks[k2];
      var l=x.last.slice(-3);if(l.length===3&&l[0]+l[1]+l[2]===3)a.good=1;});
    var A=[];for(var k3 in U){var u=U[k3];u.sc=(u.good?0:u.w*3+u.sl*2)+Math.min(u.x,6);if(u.sc>=2&&(u.x||u.w>=2||u.sl>=2))A.push(u);}
    A.sort(function(p,q){return q.sc-p.sc;});
    var c={},out=[];A.forEach(function(u){c[u.s]=(c[u.s]||0)+1;if(c[u.s]<=2&&out.length<6)out.push(u);});
    return out.map(function(u){
      var b='',m=0;for(var k in u.ks)if(u.ks[k]>m){m=u.ks[k];b=k;}b=b.split('|');
      var p=u.n?Math.round(u.ok/u.n*100):0,t=[];
      if(u.n)t.push('4週間 '+u.ok+'/'+u.n+'問 正解');if(u.x)t.push('×が残り'+u.x+'問');if(u.sl)t.push('正解だが遅い'+u.sl+'問');
      return {s:u.s,t:u.t,p:p,nn:u.n,c:COL[u.s]||'#999',a:t.join('・'),fs:u.s,fsr:b[0],fk:+b[1],ic:0};
    });
  }
  function rnW2(){
    var wg=g('WG');if(!wg||!window.WK)return;
    var W=weak();WK.length=0;W.forEach(function(w){WK.push(w);});
    wg.innerHTML=W.length?W.map(function(w,i){return '<div class="wc" data-i="'+i+'"><div class="wct">'+esc(w.s)+'</div><div class="wcn">'+esc(w.t)+'</div>'
      +(w.nn?'<div class="wb"><div class="wf" style="width:'+w.p+'%;background:'+w.c+'"></div></div>':'')+'<div class="wa">'+esc(w.a)+'</div></div>';}).join('')
      :'<div style="font-size:13px;color:var(--mt);grid-column:1/-1">まちがえた問題がたまると、ここに弱点が自動で出ます。</div>';
    wg.onclick=function(e){var el=e.target;while(el&&el!==wg){if(el.classList.contains('wc')){pW(+el.getAttribute('data-i'));return;}el=el.parentNode;}};
  }
  if(typeof window.rnW==='function')window.rnW=function(){try{rnW2();}catch(e){if(window.console)console.log('coach',e);}};

  /* ---------- 今日気をつけること・優先メニュー（ホーム）・分析（履歴） ---------- */
  function today1(R){   // 上位3つから、日がわりで1つ
    var t=[],s={};R.items.forEach(function(x){if(t.length<3&&!s[x.child]){s[x.child]=1;t.push(x);}});
    return t.length?t[Math.floor((now()+32400)/86400)%t.length]:null;
  }
  function jpJson(k,fb){try{var v=JSON.parse(localStorage.getItem(k)||'null');return v!=null?v:fb;}catch(e){return fb;}}
  function parseJaDate(s){
    if(!s)return 0;
    var m=/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(String(s));
    if(!m)return 0;
    return Math.floor(new Date(+m[1],+m[2]-1,+m[3]).getTime()/1000);
  }
  /* 直近の学習データ全体から、今やるべき優先順位と注意事項を自動更新する */
  function buildPlan(R){
    var tNow=now(),d7=tNow-7*86400,d14=tNow-14*86400,td=day(tNow),d7s=day(d7),p=P();
    var jst=new Date((tNow+32400)*1000),dow=jst.getUTCDay(); // 0日..6土
    var Lc=cur(),sub={'算数':0,'国語':0,'理科':0,'社会':0},main7=0,ic7=0,i,k,e;
    for(i=0;i<Lc.e.length;i++){
      e=Lc.e[i];if(e[0]<d7||e[0]>tNow+86400)continue;
      var u=Lc.u[e[2]];if(!u)continue;
      main7++;if(sub[u[0]]!=null)sub[u[0]]++;
    }
    var a=Lc.a||{};
    for(k in a){
      if(k<d7s)continue;
      for(i in a[k]){
        var uu=Lc.u[+i],cnt=a[k][i]?a[k][i][0]:0;
        ic7+=cnt;if(uu&&sub[uu[0]]!=null)sub[uu[0]]+=cnt;
      }
    }
    var mw=jpJson('jmw3_'+p,{e:[]}),mw7=0;
    if(mw&&mw.e)for(i=0;i<mw.e.length;i++)if(mw.e[i][0]>=d7)mw7++;
    var hb=jpJson('honban_hist_'+p,[]),hb14=0,hbLast=null;
    if(hb&&hb.length){
      hbLast=hb[hb.length-1];
      for(i=0;i<hb.length;i++)if(parseJaDate(hb[i].d)>=d14)hb14++;
    }
    var wrMath=0,WRm=window.WR||{},AQm=window.AQID||{};
    for(k in WRm){var q=AQm[k];if(q&&q.subject==='算数')wrMath++;}
    var srDue=0,srDone=0,srWait=0;
    try{var sT=window.srToday();srDue=sT.list.length;srWait=sT.wait;srDone=window.srDoneToday();}catch(e2){}
    var mathDone=0;for(i=Lc.e.length-1;i>=0&&day(Lc.e[i][0])===td;i--)if(!Lc.e[i][9]&&(Lc.u[Lc.e[i][2]]||[])[0]==='算数')mathDone++;
    var ym=jpJson('jym3_'+p,{d:{}}),ymLow=0;
    if(ym&&ym.d)for(k in ym.d){var yv=ym.d[k];if(yv&&!(String(yv[0])>=d7s)&&(yv[3]==='△'||(yv[2]>0&&yv[1]<yv[2])))ymLow++;}

    var tasks=[],seenC={};
    /* go：ホームのボタンで始めるもの（btn はボタンの文字）。done：今日の分は終わり */
    function addT(pr,tag,ch,pa,go,btn,done){
      if(seenC[tag])return;seenC[tag]=1;
      tasks.push({prio:pr,tag:tag,child:ch,parent:pa,go:go||'',btn:btn||'',done:!!done});
    }
    if(wrMath>=5||(wrMath>=1&&mathDone)||mathDone>=5){
      addT(95,'math_wr',mathDone>=5?'算数 '+mathDone+'問、できた！':'算数の「まちがえた問題」を5問'+(mathDone?'（今日はあと'+(5-mathDone)+'問）':''),
        '算数の未解消×が'+wrMath+'問あります。1日5問ずつ解き直すのがおすすめです。','math','はじめる',mathDone>=5);
    }else if(sub['算数']<15&&((main7+ic7)>=15||(srDone>0&&mw7<10))){
      addT(90,'math_low','この1週間、算数がすくなめ（'+sub['算数']+'問）だよ。標準を5問か「解き方みわけ」をやろう。',
        '直近7日の算数が'+sub['算数']+'問（解き方みわけ'+mw7+'問）と少なめです。組分けの安定のため算数を先に確保するのがおすすめです。');
    }
    if(srDue>0||srDone>0){
      addT(srDone===0?86:70,'sr',srDue?'今日の復習'+(srDone?'（のこり'+srDue+'問）':'（'+srDue+'問）'):'今日の復習 '+srDone+'問、ぜんぶできた！',
        '今日の復習：おわり'+srDone+'問・のこり'+srDue+'問（1日60問まで）'+(srWait?'。明日からに回した分が'+srWait+'問あります。30問をきるまで、新しい回をまとめて入れないのがおすすめです。':'。'),'sr','はじめる',!srDue);
    }
    if(R.items.length){
      var top=R.items[0];
      addT(top.score>=15?88:77,'coach_top',top.child,'【最優先の課題】'+top.parent);
    }
    /* 本番練習：14日のうちにやっていない科目を、ハーフで1つすすめる（前の本番練習から3日あける） */
    var hbS={},hbT=0;for(i=0;i<(hb||[]).length;i++){var ht=parseJaDate(hb[i].d);if(ht>hbT)hbT=ht;if(ht>=d14)hbS[hb[i].s]=1;}
    var hbN='';['理科','国語','社会','算数'].forEach(function(s){if(!hbN&&!hbS[s])hbN=s;});
    if(hbN&&tNow-hbT>=3*86400&&main7+ic7>=20){
      addT(80,'honban',hbN+'の本番練習（ハーフ・'+(hbN==='算数'||hbN==='国語'?20:10)+'分）',
        '直近14日間で'+hbN+'の本番練習が0回です（全科目で'+hb14+'回）。時間配分の練習に、週1〜2回のハーフがおすすめです。','hb:'+hbN,'ひらく');
    }
    if(hbLast&&((hbLast.eb||0)>=2||(hbLast.ov||0)>=3)){
      addT(78,'honban_time','本番練習では、止まったら印をつけて次へ進もう。',
        '直近の本番練習で空欄（'+hbLast.b+'問・取れたはず'+hbLast.eb+'問）や時間超え（'+hbLast.ov+'問）が出ています。飛ばす判断の練習が有効です。');
    }
    var tot7=main7+ic7,icPct=tot7?Math.round(ic7*100/tot7):0;
    if(tot7>=40&&icPct>=60&&sub['算数']<20){
      addT(75,'balance','一問一答をたくさん頑張っているね！今日はふつうの出題（算数・理科など）もやろう。',
        '直近7日のうち一問一答が'+icPct+'%を占めています。知識だけでなく考える問題（算数・長文・本番練習）に時間を回すのが効果的です。');
    }
    if(ymLow>=1){
      addT(72,'yomi','長文でまちがえた設問は、答えを見る前に「線を引くところ」を確かめてから解き直そう。',
        '長文で満点未満・△の題が'+ymLow+'題あります。同じ設問をくり返すより、線を引く箇所の確認を優先すると伸びます。');
    }
    tasks.sort(function(x,y){return y.prio-x.prio;});
    var dayNote='';
    if(dow===4||dow===5)dayNote='木・金は塾の日。おやすみでOK！ できたら「今日の復習」を少しだけ。';
    else if(dow===6)dayNote='土曜は週テストの日！終わったら、まちがえた知識だけ「テスト直し」に入れよう。';
    return {
      w7:{sub:sub,main:main7,ic:ic7,tot:tot7,icPct:icPct,mw:mw7,hb14:hb14,wrMath:wrMath,srDue:srDue,srDone:srDone,ymLow:ymLow},
      tasks:tasks,dayNote:dayNote,juku:dow===4||dow===5
    };
  }
  /* 算数の×：今日もう正解したものをのぞき、基本・標準から先に */
  function mathWrong(n){
    var M=restMap(),a=[],W=window.WR||{},Q=window.AQID||{};
    for(var id in W){var q=Q[id];if(q&&q.subject==='算数'&&q.series!=='直し'&&M[id]!==1)a.push([(LVL.indexOf(q.diff)<=1?0:LVL.indexOf(q.diff)===2?1:2)+Math.random()*0.9,q]);}
    a.sort(function(x,y){return x[0]-y[0];});return a.slice(0,n).map(function(x){return x[1];});
  }
  function go(k){
    if(k==='math'){
      var d=0,e=cur().e,td=day(now());for(var i=e.length-1;i>=0&&day(e[i][0])===td;i--)if(!e[i][9]&&(L.u[e[i][2]]||[])[0]==='算数')d++;
      var qs=mathWrong(Math.max(1,5-d)||5);if(!qs.length){window.alert('今日できる算数の×はもうないよ。');return;}
      window.SE={qs:qs,idx:0,res:[],done:false,sel:null,subs:null};shP(1);rnQ();
    }else if(k==='sr'){
      if(window.srDueList('').length)window.srStart('');else window.srStart('漢字');
    }else if(k.indexOf('hb:')===0)location.href='honban.html?s='+encodeURIComponent(k.slice(3))+'&z=0.5';
  }
  function homeCard(){
    var sr=g('SRCARD');if(!sr)return;var c=g('COHOME');
    if(!c){c=document.createElement('div');c.id='COHOME';c.style.cssText='background:#fffbea;border:1.5px solid #f3d36b;border-radius:12px;padding:11px 14px;margin-bottom:12px;font-size:14px;line-height:1.6';sr.parentNode.insertBefore(c,sr);}
    var R=analyze(),P2=buildPlan(R),x=today1(R);
    var top=P2.tasks.filter(function(t){return t.go&&(!P2.juku||t.tag==='sr');}).slice(0,3),nt='';
    top=top.filter(function(t){return !t.done;}).concat(top.filter(function(t){return t.done;}));
    if(x)nt=x.child;else P2.tasks.forEach(function(t){if(!nt&&!t.go)nt=t.child;});
    if(!top.length&&!nt&&!P2.dayNote){c.style.display='none';return;}
    c.style.display='';
    var h='<div style="font-size:12px;font-weight:700;color:#8a6a00;margin-bottom:4px">&#129517; 今日の優先メニュー</div>';
    if(P2.dayNote)h+='<div style="font-size:13px;color:#7a5b00;margin-bottom:4px">'+esc(P2.dayNote)+'</div>';
    var nums=['①','②','③'],n=0;
    for(var i=0;i<top.length;i++)h+='<div style="display:flex;align-items:center;gap:8px;margin:5px 0'+(top[i].done?';opacity:.65':'')+'"><b>'+(top[i].done?'✅':nums[n++])+'</b><span style="flex:1">'+esc(top[i].child)+'</span>'
      +(top[i].done?'':'<button type="button" data-go="'+esc(top[i].go)+'" style="border:none;border-radius:8px;background:#f5a623;color:#fff;font-size:14px;font-weight:700;font-family:inherit;padding:9px 14px;min-height:40px;white-space:nowrap;cursor:pointer">'+esc(top[i].btn)+' ▶</button>')+'</div>';
    if(nt)h+='<div style="font-size:13px;color:#6b5200;margin-top:6px;padding-top:6px;border-top:1px dashed #eed585"><b>&#128161; 気をつけること：</b>'+esc(nt)+'</div>';
    c.onclick=function(ev){var el=ev.target;while(el&&el!==c){if(el.getAttribute&&el.getAttribute('data-go')){go(el.getAttribute('data-go'));return;}el=el.parentNode;}};
    c.innerHTML=h;
  }
  function histCard(){
    var hl=g('HL');if(!hl)return;var c=g('COHIST');
    if(!c){c=document.createElement('div');c.id='COHIST';c.className='card';c.style.marginBottom='12px';hl.parentNode.insertBefore(c,hl);}
    var R=analyze(),P2=buildPlan(R),w=P2.w7;
    var h='<div class="lbl">学習の分析と今週の優先順位（自動更新・おうちの人用）</div>';
    h+='<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin-bottom:10px;font-size:13px;line-height:1.65">'
      +'<b>直近7日間のバランス</b>：算数 '+w.sub['算数']+'問／国語 '+w.sub['国語']+'問／理科 '+w.sub['理科']+'問／社会 '+w.sub['社会']+'問'
      +(w.tot?'（一問一答 '+w.icPct+'%）':'')
      +'<br>解き方みわけ '+w.mw+'問（7日）・本番練習 '+w.hb14+'回（14日）・算数×残り '+w.wrMath+'問・今日の復習 '+w.srDone+'済／のこり'+w.srDue+'問'
      +'</div>';
    if(P2.tasks.length){
      h+='<div style="font-size:13px;font-weight:700;margin-bottom:4px">今週の優先アクション（自動判定）</div>';
      P2.tasks.slice(0,4).forEach(function(t,idx){
        h+='<div style="border-left:3px solid '+(idx===0?'#e5534b':'#f5a623')+';padding:4px 10px;margin:6px 0;font-size:14px;line-height:1.6"><b>'+(idx+1)+'.</b> '+esc(t.parent)+'</div>';
      });
    }
    if(!R.n){c.innerHTML=h+'<div style="font-size:13px;color:var(--mt);margin-top:6px">問題を解くと、時間とまちがえた理由の記録がたまり、ここに4週間の分析が出ます。</div>';return;}
    h+='<div style="font-size:14px;margin:10px 0 8px"><b>直近4週間</b>：'+R.n+'問中 '+R.ok+'問正解（'+Math.round(R.ok/R.n*100)+'%）'+(R.blank?'・本番練習の空欄 '+R.blank+'問':'')+'</div>';
    if(R.items.length)R.items.slice(0,5).forEach(function(x){
      h+='<div style="border-left:3px solid '+(COL[x.sub]||'#999')+';padding:4px 10px;margin:8px 0;font-size:14px;line-height:1.65">'+esc(x.parent)
        +(x.pts.length?'<div style="font-size:13px;color:var(--mt);margin-top:3px">'+x.pts.map(function(p){return '&#128204; '+esc(p);}).join('<br>')+'</div>':'')+'</div>';});
    else h+='<div style="font-size:13px;color:var(--mt)">同じ種類のまちがいが3回以上たまると、アドバイスが出ます。</div>';
    var kk=[];try{kk=lapses();}catch(e){}
    if(kk.length)h+='<div style="font-size:14px;margin-top:8px"><b>何度も忘れている知識</b>：'+kk.map(function(x){return esc(x[1])+'（'+x[2]+'回）';}).join('、')+'</div>';
    if(R.good.length)h+='<div style="font-size:14px;margin-top:8px;color:var(--gntx)"><b>よくなった単元</b>：'+R.good.slice(0,5).map(function(x){return esc(x.sub+' '+x.unit);}).join('、')+'</div>';
    if(R.untagged*2>R.wrongMain&&R.wrongMain>=4)h+='<div style="font-size:13px;margin-top:8px;color:var(--rd)">まちがえた理由が選ばれていない問題が '+R.untagged+'/'+R.wrongMain+'問あります。選ぶほど、アドバイスが正確になります。</div>';
    c.innerHTML=h;
  }
  function refresh(){safe(homeCard);if(window.AQ&&AQ.length)safe(rnW2);}
  if(g('PG0')&&typeof window.shP==='function'&&typeof window.renderRes==='function'){
    wrap('shP',function(o){return function(n){var r=o.apply(this,arguments);if(n===0)refresh();if(n===3)safe(histCard);return r;};});
    wrap('srCard',function(o){return function(){var r=o.apply(this,arguments);safe(homeCard);return r;};});
    wrap('setProf',function(o){return function(){var r=o.apply(this,arguments);L=null;refresh();if(g('PG3').classList.contains('on'))safe(histCard);return r;};});
    wrap('rstA',function(o){return function(){var r=o.apply(this,arguments);if(window.ST2&&!ST2.total){try{localStorage.removeItem('jcl3_'+P());}catch(e){}L=null;refresh();}return r;};});
    document.addEventListener('DOMContentLoaded',function(){setTimeout(refresh,0);});
  }
  /* AI先生の保護者レポートに渡す文 */
  function text(){
    var R=analyze(),P2=buildPlan(R),w=P2.w7;
    return '直近7日：算数'+w.sub['算数']+'／国語'+w.sub['国語']+'／理科'+w.sub['理科']+'／社会'+w.sub['社会']+'（一問一答'+w.icPct+'%・みわけ'+w.mw+'・本番14日'+w.hb14+'回）。\n'
      +(P2.tasks.length?'優先事項：\n'+P2.tasks.slice(0,4).map(function(t,i){return (i+1)+'. '+t.parent;}).join('\n')+'\n':'')
      +'直近4週間 '+R.n+'問中'+R.ok+'問正解。\n'+R.items.slice(0,6).map(function(x){return '・'+x.parent;}).join('\n')
      +(R.good.length?'\n・よくなった単元：'+R.good.map(function(x){return x.sub+x.unit;}).join('、'):'')
      +'\n最近のまちがい：'+cur().e.filter(function(e){return !e[4];}).slice(-12).map(function(e){var u=L.u[e[2]]||[];return u[0]+'「'+u[3]+'」答え='+(e[8]||'なし')+' '+e[5]+'秒/目安'+e[6]+'秒';}).join('／');
  }
  window.COACH={ver:VER,data:cur,analyze:analyze,rest:restMap,vars:usedVars,mathWrong:mathWrong,plan:function(){return buildPlan(analyze());},weak:weak,text:text,refresh:refresh};
})();
