/* ===== 英検 単語スピードモード（eiken_words.js） =====
   eiken.html の body 終了タグの直前（本体のスクリプトのあと）に、
   src="eiken_words.js" の script タグを1行足すだけで動くプラグイン。eiken.html 本体のコードは書きかえない。

   本体から借りるもの（無ければ自前の代わりを使う）：
     PROF / TH / DD / DAY（グローバル変数）、speak()、spdHtml()、
     shP()・upHome()・bkExport()・bkImport()・rstA()（ラップする）
   保存キー（学習者ごと {P}）：ek_wst_ ek_wwr_ ek_wew_ ek_wday_ ek_wunl_ ／共通：ek_wcfg */
(function(){
  'use strict';
  var WD=[],WLOADED=false;
  var WS={total:0,correct:0},WWR={},WEW={},WDAY={d:'',n:0},WUNL=[];
  var WCFG={unlockAll:false,tab:'q'};
  var WSEL={stage:'',course:'10'};
  var WSE=null;            // セッション
  var UNLOCK_RATE=0.7;     // 前のステージの70%を「1回以上言えた」で次を解放
  var GRAD_REVIEW={'10':1,'20':2};  // 卒業した単語を1回に混ぜる数
  var DAILY_WORDS=10,DAILY_Q=5;

  /* ---------- 小道具 ---------- */
  function $(id){return document.getElementById(id);}
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function today(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}
  function shuf(a){var s=a.slice();for(var i=s.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=s[i];s[i]=s[j];s[j]=t;}return s;}
  function lg(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}}
  function ls(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}
  function P(){var p=(typeof window.PROF==='number')?window.PROF:parseInt(localStorage.getItem('jprof')||'1',10);return p===2?2:1;}
  function TH(){var t=(typeof window.TH==='number')?window.TH:parseInt(localStorage.getItem('jth3')||'3',10);return (isNaN(t)||t<1)?3:t;}
  function DD(){if(typeof window.DD==='boolean')return window.DD;var d=localStorage.getItem('jdd3');return d===null?true:d==='1';}
  function K(n){return 'ek_w'+n+'_'+P();}
  function cnt(v){return (v&&typeof v.c==='number')?v.c:0;}
  function say(t){if(!t)return;if(typeof window.speak==='function'){window.speak(t);return;}
    try{if('speechSynthesis' in window){speechSynthesis.cancel();var u=new SpeechSynthesisUtterance(t);u.lang='en-US';speechSynthesis.speak(u);}}catch(e){}}
  function spd(){return typeof window.spdHtml==='function'?window.spdHtml():'';}
  function wtts(txt,label){return '<button class="tts wtts" type="button" data-wsay="'+esc(txt)+'">&#128264; '+label+'</button>';}

  // 学習ログ（study_logger.js）向けの合図。受け取る側がいなくても何も起きない
  function emit(name,detail){try{document.dispatchEvent(new CustomEvent(name,{detail:detail}));}catch(e){}}

  /* ---------- 保存 ---------- */
  function wLoad(){
    WS=lg(K('st'),null)||{total:0,correct:0};
    WWR=lg(K('wr'),{})||{};WEW=lg(K('ew'),{})||{};
    WDAY=lg(K('day'),{d:'',n:0})||{d:'',n:0};WUNL=lg(K('unl'),[])||[];
    WCFG=lg('ek_wcfg',{unlockAll:false,tab:'q'})||{unlockAll:false,tab:'q'};
  }
  function wSave(){ls(K('st'),WS);ls(K('wr'),WWR);ls(K('ew'),WEW);ls(K('day'),WDAY);ls(K('unl'),WUNL);}
  function wSaveCfg(){ls('ek_wcfg',WCFG);}

  /* ---------- ステージ ---------- */
  // ステージ＝「級＋番号」。4級 → 3級 の順、番号の小さい順に並べる
  function skey(w){return String(w.grade||'4')+'-'+(w.stage||1);}
  function stages(){
    var m={},list=[];
    for(var i=0;i<WD.length;i++){var k=skey(WD[i]);if(!m[k]){m[k]={key:k,grade:String(WD[i].grade||'4'),no:WD[i].stage||1,words:[]};list.push(m[k]);}m[k].words.push(WD[i]);}
    list.sort(function(a,b){var ga=parseInt(a.grade,10),gb=parseInt(b.grade,10);if(ga!==gb)return gb-ga;return a.no-b.no;});
    return list;
  }
  function sLabel(s){return s.grade+'級 Stage '+s.no;}
  function stat(s){var g=0,ok=0;for(var i=0;i<s.words.length;i++){var c=cnt(WEW[s.words[i].id]);if(c>=TH())g++;if(c>=1)ok++;}return {grad:g,ok:ok,all:s.words.length};}
  // 開いているか：手動解除・最初のStage・一度解放されたStage（解放は保存され、あとで成績が下がっても閉じない）
  function isOpen(list,i){return !!(WCFG.unlockAll||i===0||WUNL.indexOf(list[i].key)>=0);}
  // 前のStageが開いていて、その70%を「1回以上言えた」なら次を解放。新しく開いたStageを返す
  function checkUnlock(){
    var list=stages(),news=[];
    for(var i=1;i<list.length;i++){
      if(WUNL.indexOf(list[i].key)>=0)continue;
      if(!(i===1||WUNL.indexOf(list[i-1].key)>=0))break;
      var st=stat(list[i-1]);
      if(st.all>0&&st.ok/st.all>=UNLOCK_RATE){WUNL.push(list[i].key);news.push(list[i]);}else break;
    }
    if(news.length)wSave();
    return news;
  }

  /* ---------- 卒業カウント（単語用） ---------- */
  // 初めて「言えた」で c=1。別の日に「言えた」で +1。c>=TH で卒業。「言えなかった」で c=0・×リストへ
  function wApply(id,ok){
    var td=today(),cur=WEW[id];
    if(!ok){WEW[id]={c:0,d:''};WWR[id]=1;return 'reset';}
    delete WWR[id];
    if(!cur){WEW[id]={c:1,d:td};return TH()<=1?'graduated':'first';}
    if(DD()&&cur.d===td)return 'same_day';
    var c=cnt(cur)+1;WEW[id]={c:c,d:td};
    return c>=TH()?'graduated':'inc';
  }

  /* ---------- 出題の選び方 ---------- */
  function poolWords(){
    var list=stages(),out=[];
    for(var i=0;i<list.length;i++){
      if(!isOpen(list,i))continue;
      if(WSEL.stage&&WSEL.stage!==list[i].key)continue;
      out=out.concat(list[i].words);
    }
    return out;
  }
  function pickWords(){
    var pool=poolWords(),td=today(),th=TH();
    if(WSEL.course==='wr'){return shuf(pool.filter(function(w){return WWR[w.id];})).slice(0,20);}
    var n=WSEL.course==='20'?20:10,used={},out=[];
    function take(arr,max){for(var i=0;i<arr.length&&out.length<n&&max>0;i++){if(used[arr[i].id])continue;used[arr[i].id]=1;out.push(arr[i]);max--;}}
    var wr=[],grad=[],due=[],fresh=[],todayDone=[];
    for(var i=0;i<pool.length;i++){var w=pool[i],v=WEW[w.id],c=cnt(v);
      if(WWR[w.id])wr.push(w);
      else if(c>=th)grad.push(w);
      else if(!v)fresh.push(w);
      else if(v.d===td)todayDone.push(w);
      else due.push(w);}
    take(shuf(wr),Math.floor(n/2));                  // 1) ×リストを最大半分
    take(shuf(grad.filter(function(w){return WEW[w.id].d!==td;})),GRAD_REVIEW[n===20?'20':'10']); // 2) 卒業した単語を少しだけ（忘れていないか）
    var rest=n-out.length;
    take(shuf(due),Math.ceil(rest/2));               // 3) 覚えかけ（今日まだカウントしていない）
    take(fresh,n);                                    // 4) まだ出ていない単語（データの順＝やさしい順）
    take(shuf(due),n);take(shuf(todayDone),n);take(shuf(grad),n);take(shuf(wr),n); // 5) 足りなければ何でも
    return shuf(out);
  }

  /* ---------- 画面づくり ---------- */
  var CSS='.wtab{display:flex;gap:6px;margin-bottom:12px}.wtab button{flex:1;min-height:44px;border:1.5px solid var(--b2,#ccc);background:var(--card,#fff);border-radius:10px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit;color:var(--mt,#666)}.wtab button.on{border-color:var(--bl,#2558c8);background:var(--blbg,#eaf0fd);color:var(--bltx,#1a3a8f)}'
   +'.wmenu{background:var(--card,#fff);border:1px solid var(--b1,#e5e3dc);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:13px;line-height:1.9}.wmenu b{font-size:14px}.wmenu .dn{color:var(--gn,#1e7a3c);font-weight:700}.wmenu .td{color:var(--am,#b06a00);font-weight:700}'
   +'.wst{display:flex;flex-direction:column;gap:6px;margin-bottom:12px}.wsb{border:1.5px solid var(--b2,#ccc);background:var(--card,#fff);border-radius:10px;padding:10px 12px;text-align:left;cursor:pointer;font-family:inherit;color:var(--tx,#222)}.wsb.on{border-color:var(--bl,#2558c8);background:var(--blbg,#eaf0fd)}.wsb:disabled{opacity:.45;cursor:default}.wsb .t{font-size:14px;font-weight:700}.wsb .s{font-size:11px;color:var(--mt,#666);margin-top:2px}.wbar{height:6px;background:var(--b1,#e5e3dc);border-radius:3px;overflow:hidden;margin-top:6px;position:relative}.wbar i{position:absolute;left:0;top:0;bottom:0;background:#9cc3f0}.wbar u{position:absolute;left:0;top:0;bottom:0;background:var(--gn,#1e7a3c)}'
   +'.wcard{background:var(--card,#fff);border:2px solid var(--b1,#e5e3dc);border-radius:16px;padding:26px 16px;text-align:center;min-height:220px;cursor:pointer;-webkit-user-select:none;user-select:none;touch-action:manipulation}.wen{font-size:34px;font-weight:800;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;margin:14px 0 6px;word-break:break-word}.wja{font-size:22px;font-weight:700;color:var(--rd,#c0392b);margin:10px 0}.wex{font-size:17px;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;margin-top:12px;line-height:1.6}.wexj{font-size:13px;color:var(--mt,#666);margin-top:4px}.whint{font-size:12px;color:var(--ht,#999);margin-top:18px}'
   +'.wjd{display:flex;gap:10px;margin-top:12px}.wjd button{flex:1;padding:14px;border-radius:10px;font-size:16px;font-weight:700;cursor:pointer;font-family:inherit;min-height:52px}.wng{border:1.5px solid var(--rd,#c0392b);background:var(--card,#fff);color:var(--rd,#c0392b)}.wok{border:none;background:var(--gn,#1e7a3c);color:#fff}.wshow{width:100%;margin-top:12px;padding:14px;border:none;border-radius:10px;background:var(--bl,#2558c8);color:#fff;font-size:16px;font-weight:700;font-family:inherit;cursor:pointer;min-height:52px}'
   +'.wbadge{display:inline-block;margin-top:12px;padding:5px 10px;border-radius:20px;font-size:12px;font-weight:700;background:var(--blbg,#eaf0fd);color:var(--bltx,#1a3a8f)}.wbadge.g{background:var(--ambg,#fdf4e3);color:var(--amtx,#6b4000)}'
   +'.wcel{background:var(--ambg,#fdf4e3);color:var(--amtx,#6b4000);border-radius:10px;padding:12px;font-weight:700;margin:10px 0;font-size:15px}.wwl{text-align:left;margin-top:12px;font-size:13px}.wwl div{padding:6px 8px;border-bottom:1px solid var(--b1,#e5e3dc)}';

  function inject(){
    var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
    var home=$('HOME'),main=$('MAIN');if(!home||!main)return false;
    // 既存の「問題」カード（出題設定）を探す
    var qcard=$('OM')?$('OM').closest('.card'):null;
    var menu=document.createElement('div');menu.className='wmenu';menu.id='WMENU';
    var tab=document.createElement('div');tab.className='wtab';tab.id='WTAB';
    tab.innerHTML='<button type="button" data-t="q">&#128221; 問題</button><button type="button" data-t="w">&#128292; 単語</button>';
    var wcard=document.createElement('div');wcard.className='card';wcard.id='WCARD';wcard.style.display='none';
    var lc=$('LCARD');   // リスニングのカードがあれば、その上にメニューを置く
    if(qcard){qcard.parentNode.insertBefore(menu,lc||qcard);qcard.parentNode.insertBefore(tab,qcard);qcard.parentNode.insertBefore(wcard,qcard.nextSibling);}
    else{home.appendChild(menu);home.appendChild(tab);home.appendChild(wcard);}
    tab.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;WCFG.tab=b.getAttribute('data-t');wSaveCfg();renderHome();});
    // 単語のページ
    var p1=document.createElement('div');p1.className='pg';p1.id='PGW1';
    var p2=document.createElement('div');p2.className='pg';p2.id='PGW2';
    main.appendChild(p1);main.appendChild(p2);
    // 設定画面のカード
    var pg4=$('PG4');
    if(pg4){var c=document.createElement('div');c.className='card';c.id='WCFGC';
      c.innerHTML='<div class="lbl">単語スピード</div><div id="WDI" style="font-size:13px;color:var(--mt);margin-bottom:8px"></div>'
        +'<label style="display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer"><input type="checkbox" id="WUNLALL" style="width:18px;height:18px"> 単語のStage制限をすべて解除する（保護者用）</label>'
        +'<div style="font-size:11px;color:var(--ht);margin-top:6px;line-height:1.6">ふだんは、前のStageの70%を「1回以上言えた」にすると次のStageが開きます。卒業は中学受験アプリと同じルール（別の日に連続で言えた回数）です。</div>';
      pg4.insertBefore(c,pg4.children[1]||null);
      $('WUNLALL').addEventListener('change',function(){WCFG.unlockAll=this.checked;wSaveCfg();renderCfg();});}
    // 読み上げボタン
    document.addEventListener('click',function(e){var b=e.target.closest?e.target.closest('.wtts'):null;if(b){e.stopPropagation();say(b.getAttribute('data-wsay'));}},true);
    return true;
  }

  function todayN(){return WDAY.d===today()?WDAY.n:0;}
  function todayQ(){var d=window.DAY;return (d&&d.d===today())?(d.n||0):0;}
  function renderMenu(){
    var m=$('WMENU');if(!m)return;var w=todayN(),q=todayQ();
    var hasL=typeof window.lsTodayN==='function',l=hasL?window.lsTodayN():0,DL=window.LS_DAILY||1;
    var all=w>=DAILY_WORDS&&q>=DAILY_Q&&(!hasL||l>=DL);
    m.innerHTML='<b>今日のメニュー</b>　'+(all?'<span class="dn">&#127881; ぜんぶできた！今日の英語はおしまい</span>':'')
      +'<br>① 単語 '+DAILY_WORDS+'語：'+(w>=DAILY_WORDS?'<span class="dn">&#9989; '+w+'語</span>':'<span class="td">'+w+' / '+DAILY_WORDS+'</span>')
      +'<br>② 問題 '+DAILY_Q+'問：'+(q>=DAILY_Q?'<span class="dn">&#9989; '+q+'問</span>':'<span class="td">'+q+' / '+DAILY_Q+'</span>')
      +(hasL?'<br>③ リスニング '+DL+'問：'+(l>=DL?'<span class="dn">&#9989; '+l+'問</span>':'<span class="td">'+l+' / '+DL+'</span>'):'');
  }
  function renderHome(){
    if(!$('WTAB'))return;
    var tq=WCFG.tab!=='w';
    var bs=$('WTAB').querySelectorAll('button');for(var i=0;i<bs.length;i++)bs[i].classList.toggle('on',(bs[i].getAttribute('data-t')==='w')!==tq);
    var qcard=$('OM')?$('OM').closest('.card'):null;if(qcard)qcard.style.display=tq?'':'none';
    $('WCARD').style.display=tq?'none':'';
    renderMenu();
    if(!tq)renderWCard();
  }
  function renderWCard(){
    var c=$('WCARD');
    if(!WLOADED){c.innerHTML='<div class="lbl">単語スピード</div><div style="color:var(--mt);font-size:13px">単語データを読み込み中…</div>';return;}
    if(!WD.length){c.innerHTML='<div class="lbl">単語スピード</div><div style="color:var(--rd);font-size:13px">eiken_words.json が読み込めませんでした。</div>';return;}
    var list=stages(),h='<div class="lbl">どのStage？</div><div class="wst">';
    if(WSEL.stage){var ok=false;for(var i=0;i<list.length;i++)if(list[i].key===WSEL.stage&&isOpen(list,i))ok=true;if(!ok)WSEL.stage='';}
    var openN=0;for(var j=0;j<list.length;j++)if(isOpen(list,j))openN++;
    h+='<button class="wsb'+(WSEL.stage===''?' on':'')+'" data-s=""><div class="t">'+(openN>1?'開いているStageぜんぶ（ミックス）':'おまかせ')+'</div><div class="s">開いているStageから出します</div></button>';
    for(var k=0;k<list.length;k++){
      var s=list[k],st=stat(s),op=isOpen(list,k);
      var gp=Math.round(st.grad/st.all*100),op1=Math.round(st.ok/st.all*100);
      var sub=op?('卒業 '+st.grad+' / '+st.all+'語　（1回以上言えた '+st.ok+'語）'):('&#128274; '+sLabel(list[k-1])+'で70%（'+Math.ceil(list[k-1].words.length*UNLOCK_RATE)+'語）を言えたら開きます');
      h+='<button class="wsb'+(WSEL.stage===s.key?' on':'')+'" data-s="'+s.key+'"'+(op?'':' disabled')+'><div class="t">'+sLabel(s)+'</div><div class="s">'+sub+'</div>'
        +(op?'<div class="wbar"><i style="width:'+op1+'%"></i><u style="width:'+gp+'%"></u></div>':'')+'</button>';
    }
    // データがまだ無いステージの予告（次の番号）
    if(list.length){var last=list[list.length-1];h+='<button class="wsb" disabled><div class="t">'+last.grade+'級 Stage '+(last.no+1)+'</div><div class="s">準備中（データ未追加）</div></button>';}
    h+='</div><div class="lbl">どれだけやる？</div><div class="opt" id="WOC">'
      +'<button data-v="10" class="'+(WSEL.course==='10'?'on':'')+'">10語<small>おすすめ</small></button>'
      +'<button data-v="20" class="'+(WSEL.course==='20'?'on':'')+'">20語</button>'
      +'<button data-v="wr" class="'+(WSEL.course==='wr'?'on':'')+'">苦手だけ<small>言えなかった単語</small></button></div>';
    var pool=poolWords(),wrn=pool.filter(function(w){return WWR[w.id];}).length;
    var n=WSEL.course==='wr'?Math.min(20,wrn):Math.min(WSEL.course==='20'?20:10,pool.length);
    h+='<div class="mc">出題：'+n+'語（苦手 '+wrn+'語）</div><button class="stbtn" id="WST"'+(n?'':' disabled')+'>単語スタート &#9654;</button>';
    c.innerHTML=h;
    var sb=c.querySelectorAll('.wsb');for(var m=0;m<sb.length;m++)sb[m].addEventListener('click',function(){if(this.disabled||!this.hasAttribute('data-s'))return;WSEL.stage=this.getAttribute('data-s');renderWCard();});
    var ob=$('WOC').querySelectorAll('button');for(var o=0;o<ob.length;o++)ob[o].addEventListener('click',function(){WSEL.course=this.getAttribute('data-v');renderWCard();});
    $('WST').addEventListener('click',function(){var ws=pickWords();if(ws.length)wStart(ws);});
  }
  function renderCfg(){
    if(!$('WDI'))return;
    var list=stages(),t=list.map(function(s){var st=stat(s);return sLabel(s)+'：'+s.words.length+'語（卒業'+st.grad+'）';});
    $('WDI').textContent=WLOADED?('単語 '+WD.length+'語 — '+(t.join(' / ')||'なし')):'読み込み中…';
    $('WUNLALL').checked=!!WCFG.unlockAll;
  }

  /* ---------- ページ切り替え ---------- */
  function showW(id){
    var ps=$('MAIN').querySelectorAll('.pg');for(var i=0;i<ps.length;i++)ps[i].classList.toggle('on',ps[i].id===id);
    ['NB0','NB1','NB2'].forEach(function(n,i){var b=$(n);if(b)b.classList.toggle('on',i===0);});
    try{$('MAIN').scrollTop=0;}catch(e){}
  }

  /* ---------- 出題 ---------- */
  function wStart(ws){WSE={ws:ws,i:0,ok:0,ng:0,wrong:[],before:{}};showW('PGW1');wRender();}
  function badge(w){
    var v=WEW[w.id],c=cnt(v),th=TH();
    if(WWR[w.id])return '<span class="wbadge">&#128260; 前回は言えなかった単語</span>';
    if(!v)return '<span class="wbadge">&#10024; はじめての単語</span>';
    if(c>=th)return '<span class="wbadge g">&#127891; 卒業ずみ（ふく習）</span>';
    if(DD()&&v.d===today())return '<span class="wbadge">&#128197; 今日はカウントずみ（'+c+'/'+th+'）</span>';
    return '<span class="wbadge">&#128200; 卒業まであと'+(th-c)+'回</span>';
  }
  function wRender(){
    var w=WSE.ws[WSE.i];if(!w){wFinish();return;}
    WSE.shown=false;
    var pg=$('PGW1');
    pg.innerHTML='<div class="ph"><div class="pp">'+(WSE.i+1)+' / '+WSE.ws.length+'語</div><button class="sbtn" id="WEND" type="button" style="min-height:34px;padding:4px 12px">終了</button></div>'
      +'<div class="wcard" id="WC"><div class="qm" style="justify-content:center"><span class="tg">'+esc(w.pos||'')+'</span><span class="tg">'+esc(String(w.grade||'4'))+'級 Stage '+esc(String(w.stage||1))+'</span></div>'
      +'<div class="wen">'+esc(w.en)+'</div><div>'+wtts(w.tts||w.en,'単語を聞く')+'</div>'
      +'<div id="WBK" style="display:none"></div><div class="whint" id="WHT">意味を言ってから、カードをタップ</div></div>'
      +'<button class="wshow" id="WSH" type="button">意味を見る</button>'
      +'<div class="wjd" id="WJD" style="display:none"><button class="wng" id="WNG" type="button">まだ</button><button class="wok" id="WOK" type="button">言えた！</button></div>';
    $('WC').addEventListener('click',function(e){if(e.target.closest('button'))return;wFlip();});
    $('WSH').addEventListener('click',wFlip);
    $('WNG').addEventListener('click',function(){wJudge(false);});
    $('WOK').addEventListener('click',function(){wJudge(true);});
    $('WEND').addEventListener('click',function(){if(WSE.ok+WSE.ng>0)wFinish();else wHome();});
    try{$('MAIN').scrollTop=0;}catch(e){}
  }
  function wFlip(){
    if(WSE.shown)return;WSE.shown=true;var w=WSE.ws[WSE.i];
    var b=$('WBK');b.style.display='block';
    b.innerHTML='<div class="wja">'+esc(w.ja)+'</div>'
      +(w.ex?'<div class="wex">'+esc(w.ex)+'</div><div class="wexj">'+esc(w.exJa||'')+'</div><div>'+wtts(w.ex,'例文を聞く')+spd()+'</div>':'')
      +badge(w);
    $('WHT').style.display='none';$('WSH').style.display='none';$('WJD').style.display='flex';
  }
  function wJudge(ok){
    var w=WSE.ws[WSE.i];if(!w)return;
    var r=wApply(w.id,ok);
    emit('ekw:judge',{sess:WSE,index:WSE.i,word:w,ok:!!ok,course:WSEL.course});
    WS.total++;if(ok){WS.correct++;WSE.ok++;}else{WSE.ng++;WSE.wrong.push(w);}
    if(r==='graduated')WSE.grad=(WSE.grad||0)+1;
    var td=today();if(WDAY.d!==td)WDAY={d:td,n:0};WDAY.n++;
    wSave();
    WSE.i++;if(WSE.i>=WSE.ws.length)wFinish();else wRender();
  }
  function wFinish(){
    if(typeof window.stopSpeak==='function')window.stopSpeak();
    emit('ekw:finish',{sess:WSE,complete:WSE.i>=WSE.ws.length});
    var news=checkUnlock(),n=WSE.ok+WSE.ng,p=n?Math.round(WSE.ok/n*100):0,tn=todayN();
    var h='<div class="card rc"><div class="rscore" style="color:'+(p>=80?'var(--gn)':p>=50?'var(--am)':'var(--rd)')+'">'+WSE.ok+'/'+n+'</div>'
      +'<div style="font-size:14px;color:var(--mt);margin-bottom:8px">語 言えました</div>';
    if(WSE.grad)h+='<div style="font-size:14px;font-weight:700;color:var(--amtx);margin-bottom:6px">&#127891; '+WSE.grad+'語が卒業！</div>';
    for(var i=0;i<news.length;i++)h+='<div class="wcel">&#127881; '+esc(sLabel(news[i]))+' が開きました！</div>';
    h+='<div style="font-size:13px;color:var(--gntx);margin-bottom:14px">今日の単語：'+tn+'語'+(tn>=DAILY_WORDS?'　今日の単語はここまででOK！':'')+'</div>';
    if(WSE.wrong.length)h+='<button class="rpb" id="WRT" type="button">言えなかった'+WSE.wrong.length+'語をもう一度</button>';
    h+='<button class="rpb'+(WSE.wrong.length?' sub':'')+'" id="WHB" type="button">ホームへ</button>';
    if(WSE.wrong.length){h+='<div class="wwl">';for(var j=0;j<WSE.wrong.length;j++)h+='<div><b>'+esc(WSE.wrong[j].en)+'</b>　'+esc(WSE.wrong[j].ja)+'</div>';h+='</div>';}
    h+='</div>';
    $('PGW2').innerHTML=h;
    try{var hs=window.HS;if(Array.isArray(hs)){hs.push({d:new Date().toLocaleDateString('ja-JP'),s:WSE.ok+'/'+n,p:p,m:'単語スピード'});ls('ek_hi_'+P(),hs.slice(-60));}}catch(e){}
    if($('WRT')){var wr=WSE.wrong.slice();$('WRT').addEventListener('click',function(){wStart(shuf(wr));});}
    $('WHB').addEventListener('click',wHome);
    showW('PGW2');
  }
  function wHome(){if(typeof window.gH==='function')window.gH();else{showW('PG0');renderHome();}}

  /* ---------- 本体の関数をラップ ---------- */
  function wrap(name,fn){var o=window[name];if(typeof o!=='function')return;window[name]=function(){return fn(o,arguments);};}
  // ページ切り替え：本体の shP は PG0〜PG4 しか知らないので、単語のページを閉じる
  wrap('shP',function(o,a){var r=o.apply(this,a);['PGW1','PGW2'].forEach(function(id){var e=$(id);if(e)e.classList.remove('on');});if(a[0]===4)renderCfg();return r;});
  // ホーム更新・学習者切り替え：単語データも読み直す
  wrap('upHome',function(o,a){var r=o.apply(this,a);wLoad();renderHome();return r;});
  // バックアップ：本体のコードに w（単語データ）を足す
  function dec(s){return JSON.parse(decodeURIComponent(escape(atob(s))));}
  function enc(o){return btoa(unescape(encodeURIComponent(JSON.stringify(o))));}
  wrap('bkExport',function(o,a){
    var r=o.apply(this,a),ta=$('BKTA');
    try{var d=dec(ta.value);d.w={st:WS,wr:WWR,ew:WEW,day:WDAY,unl:WUNL};ta.value=enc(d);}catch(e){}
    return r;
  });
  function withConfirm(o,ctx,a){
    var orig=window.confirm,said=false;
    window.confirm=function(m){said=orig.call(window,m);return said;};
    try{o.apply(ctx,a);}finally{window.confirm=orig;}
    return said;
  }
  wrap('bkImport',function(o,a){
    var d=null;try{d=dec(($('BKTA').value||'').trim());}catch(e){}
    var yes=withConfirm(o,this,a);
    if(yes&&d&&d.app==='eiken'){
      var w=d.w||{};  // 古いバックアップ（単語なし）は空で始める
      WS=w.st||{total:0,correct:0};WWR=w.wr||{};WEW=w.ew||{};WDAY=w.day||{d:'',n:0};WUNL=w.unl||[];
      wSave();renderHome();
    }
  });
  wrap('rstA',function(o,a){
    var yes=withConfirm(o,this,a);
    if(yes){WS={total:0,correct:0};WWR={};WEW={};WDAY={d:'',n:0};WUNL=[];wSave();renderHome();}
  });

  /* ---------- 起動 ---------- */
  function boot(){
    if(!inject())return;
    wLoad();renderHome();
    fetch('eiken_words.json').then(function(r){if(!r.ok)throw new Error(r.status);return r.json();})
      .then(function(d){WD=Array.isArray(d)?d:(d.words||[]);WLOADED=true;checkUnlock();renderHome();renderCfg();})
      .catch(function(){WD=[];WLOADED=true;renderHome();});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
