/* ===== 解き方みわけ（miwake.js） =====
   index.html で、study_coach.js のあと・study_sync.js の前に1行で読み込む。本体のコードは変えない。
   ・算数の文章題を読んで、計算はせずに「どの解き方か」だけを4つから選ぶ（1回10問・1問20秒がめやす）
   ・問題文は questions.json の問題（ITEMS の id）と、ここに書いた CUSTOM の問題を使う。単元名は出さない
   ・まちがえた問題は、次の日から先に出す。まちがえやすい解き方ほど多く出す。最近出た問題は出さない
   ・保存キー：jmw3_{学習者} = {v:1, e:[[時刻(秒), 問題id, ○1/×0, かかった秒, 選んだ解き方, 正しい解き方]…]}（同期にも自動で入る）
   ・学習ログ：study_logger.js に合図（mw:judge / mw:finish）を出す
   ・問題を足すとき：正しい解き方が1つに決まるものだけ。ほかの解き方でも解けるときは、その名前を「-」のあとに書いて選択肢から外す */
(function(){
  'use strict';
  var N=10,TGT=20,MAXE=400;
  /* 解き方：[名前, 見分けるサイン] */
  var M={
    wasa:['和差算','2つの「合計」と「ちがい（差）」が分かっている。「□倍」は出てこない'],
    bunpai:['分配算','「□倍」と、合計（または差）が分かっている。小さい方を①とおく'],
    yaritori:['やりとりの問題','「わたす・もらう」で数が動く。動かしたあとの図をかいて、もとにもどす'],
    tsuru:['つるかめ算','1つ分のちがう2種類が「合わせて□個」で、全部の合計も分かっている。全部を一方と考える'],
    shokyo:['消去算','同じ2種類の「買い方が2通り」あって、それぞれの代金が分かっている。数をそろえて引く'],
    kabusoku:['過不足算','配り方（1つ分）を変えると、「あまる・足りない」が変わる。人数や個数は変わらない'],
    ueki:['植木算','「間の数」と「木の数」のちがいを考える。両はしがあるか、まるくつながるかを見る'],
    shuki:['周期算','同じならびが「くり返し」出てくる。1セットの数でわって、あまりを見る'],
    tousa:['等差数列','「同じ数ずつ」ふえる（へる）。はじめの数＋公差×(□−1)'],
    yakusu:['約数・最大公約数','あまりなく「わける・切る」。できるだけ大きく・多く、なら最大公約数'],
    baisu:['倍数・最小公倍数','「どちらでもわり切れる」「次にそろう・同時になる」数をさがす。いちばん小さい、なら最小公倍数'],
    heikin:['平均','「平均」が出てきたら、まず 平均×個数 で合計を出す'],
    deai:['旅人算（出会い）','2人が「向かい合って・反対向き」に進む。1分で、速さの和だけ近づく'],
    oitsuki:['旅人算（追いつき）','2人が「同じ向き」に進む。1分で、速さの差だけちぢまる'],
    hayasa:['速さの公式だけ','動くのは1人。道のり・速さ・時間の2つから、残りを出す'],
    wariai:['割合','「もとにする量の何倍・何分のいくつ」。もとにする量はどれかを先に決める']
  };
  /* 似ていてまちがえやすい解き方（前にあるものほど、よく選択肢に出す） */
  var NEAR={wasa:'bunpai yaritori tsuru heikin',bunpai:'wasa yaritori wariai tsuru shokyo',yaritori:'bunpai kabusoku wasa wariai shokyo',
    tsuru:'shokyo kabusoku wasa heikin bunpai',shokyo:'tsuru kabusoku wasa bunpai',kabusoku:'tsuru shokyo bunpai yaritori yakusu',
    ueki:'tousa shuki baisu hayasa yakusu',shuki:'tousa ueki baisu heikin',tousa:'shuki ueki baisu wasa',yakusu:'baisu kabusoku ueki bunpai',
    baisu:'yakusu shuki ueki tousa',heikin:'wasa tsuru kabusoku bunpai',deai:'oitsuki hayasa tsuru wasa',oitsuki:'deai hayasa kabusoku wasa',
    hayasa:'deai oitsuki wariai tsuru',wariai:'bunpai heikin hayasa wasa'};
  var ITEMS={
    wasa:'s4u-04-01-001 s4u-04-a-020 v2-u04-s-001 k4-a-si-01-heikin d2-a2-003-bunpai s4u-04-01-002-bunpai',
    bunpai:'a2c-003 a2c-010 a2c-021-wasa a2c-016-wasa s4u-01-a-011 s4u-01-a-020-wasa a6c-204-wariai a2c-101-wasa v2-u04-s-005-wasa',
    yaritori:'s4d-02-a-001 a2c-005 a2c-008 a2c-013 v7-d02-01 d2-a2-006-bunpai-wasa d2-a2-009-bunpai-wasa a2c-018 a2c-023-bunpai-wasa d-a-02-2-bunpai-wasa d2-a2-011-bunpai-wasa d2-a2-014-bunpai-wasa v6-u04-02-bunpai-wasa',
    tsuru:'s18-a-004 s18-a-006 s18-a-009 s18-a-012 s18-a-014 s18-a-019 s18-a-023 s18-a-028 s18-a-029 s18-a-031 s18-a-036 h18-a-001 h18-a-003 s20-a-016 v7-u01-01 v5-u01-02',
    shokyo:'s4u-18-a-001 s4u-18-a-010 v7-u18-01 s4d-11-01-001 s4d-11-a-020 v7-d11-01 d-a-11-2 s4d-11-a-010 v4-d11-01 xd-a-11-2',
    kabusoku:'d2-a2-005 v6-u01-01',
    ueki:'s4u-12-01-001 s4u-12-a-020 s4u-12-a-010 v7-u12-01 s15S-a-009 v4-u12-01 s15S-a-010 s15S-a-011 k18a-006',
    shuki:'s4u-13-01-001 t15-a-002 t15-a-003 s4u-13-a-010 t15-a-005 t15-a-006 t15-a-008-baisu t15-a-009-baisu v7-u13-01 s15S-a-017 nx-u17-s2-2-baisu d-a-18-1',
    tousa:'s4u-14-a-020 t15-a-102 s14S-a-002-ueki s14S-a-020 s14S-a-009 k18a-002 k18a-009',
    yakusu:'t16-a-009 t16-a-010 v4-u16-01 nx-u16-s2-2 s16S-a-010 h16-a-002 h16-a-003 s4u-16-a-020',
    baisu:'s17-a-006 s17-a-009 s17b-a-008 s17-a-012 s17b-a-012',
    heikin:'s18-a-025-tsuru s18-a-034 a14n-004',
    deai:'s4d-12-a-020 d-a-13-1 v3-d13-001',
    oitsuki:'s4d-13-a-020 d-a-13-2 xd-a-13-2',
    hayasa:'a13n-002 a13n-018 v7-d13-01 d-a-13-3',
    wariai:'a6c-101 a6c-106 a6c-109 a6c-112 a6c-015 d2-a2-017'
  };
  var CUSTOM=[
    ['kabusoku','画用紙を子どもたちに配ります。1人に4枚ずつ配ると10枚あまり、1人に6枚ずつ配ると4枚足りません。子どもは何人いますか。'],
    ['kabusoku','えんぴつを何人かに配ります。1人に3本ずつ配ると12本あまり、1人に5本ずつ配っても2本あまります。えんぴつは全部で何本ありますか。'],
    ['kabusoku','長いすに子どもがすわります。1きゃくに4人ずつすわると7人がすわれず、1きゃくに5人ずつすわると、ちょうど全員がすわれます。長いすは何きゃくありますか。'],
    ['kabusoku','持っているお金で、1本80円の花を何本か買うと40円あまります。同じ本数だけ1本100円の花を買うには、60円足りません。何本買うつもりでしたか。'],
    ['kabusoku','遠足の費用を集めます。1人300円ずつ集めると800円足りず、1人350円ずつ集めると700円あまります。集める人数は何人ですか。'],
    ['wasa','ある日の昼の長さは、夜の長さより2時間40分長いそうです。この日の昼の長さは何時間何分ですか。'],
    ['wasa','まわりの長さが60cmの長方形があります。たては横より6cm長いです。たての長さは何cmですか。'],
    ['wasa','2つの整数があります。2つをたすと75で、大きい方から小さい方をひくと13です。大きい方の整数はいくつですか。'],
    ['wasa','姉と妹がおはじきを合わせて52個持っています。姉は妹より8個多く持っています。妹は何個持っていますか。'],
    ['baisu','たて12cm、横18cmのタイルを、同じ向きにすきまなくならべて正方形を作ります。いちばん小さい正方形の1辺は何cmですか。'],
    ['baisu','赤いランプは8秒ごと、青いランプは12秒ごとに光ります。今、2つが同時に光りました。次に同時に光るのは何秒後ですか。'],
    ['baisu','高さ6cmの箱と、高さ8cmの箱を、別々に積み上げていきます。はじめて同じ高さになるのは何cmのときですか。'],
    ['baisu','兄は4日ごと、弟は6日ごとに図書館へ行きます。今日、2人とも図書館へ行きました。次に2人が同じ日に行くのは何日後ですか。'],
    ['yakusu','長さ48cmと72cmの2本のリボンを、どちらもあまりが出ないように、同じ長さに切り分けます。できるだけ長く切ると、1本は何cmになりますか。'],
    ['deai','家と駅は1800mはなれています。姉は家から駅へ分速70mで、妹は駅から家へ分速50mで、同時に出発しました。2人は何分後に出会いますか。'],
    ['deai','360kmはなれたA町とB町から、2台の車が向かい合って同時に出発しました。時速50kmと時速40kmで走ると、何時間後に出会いますか。'],
    ['oitsuki','妹は姉の800m前を分速60mで歩いています。姉は同じ道を同じ向きに、分速80mで歩きます。姉は何分後に妹にならびますか。'],
    ['oitsuki','1周1200mの池のまわりを、兄は分速90m、弟は分速60mで、同じ場所から同じ向きに同時に走り始めました。兄が弟をはじめて追いこすのは何分後ですか。'],
    ['ueki','1本の丸太を8つに切り分けます。1回切るのに5分かかります。休まずに切ると、全部切り終わるまでに何分かかりますか。'],
    ['ueki','ビルの1つ上の階まで階段で上がるのに20秒かかります。同じ速さで、1階から5階まで上がるのに何秒かかりますか。','hayasa'],
    ['tousa','ご石を、1番目に4個、2番目に7個、3番目に10個、4番目に13個…とならべていきます。20番目には何個ならべますか。'],
    ['tousa','ホールのいすは、1列目が12きゃくで、1列うしろになるごとに3きゃくずつふえます。15列目には何きゃくありますか。']
  ];
  function g(i){return document.getElementById(i);}
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function sh(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}
  function now(){return Math.floor(Date.now()/1000);}
  function dayOf(t){return Math.floor((t+32400)/86400);}
  function key(){return 'jmw3_'+(window.PROF===2?2:1);}
  function load(){var d=null;try{d=JSON.parse(localStorage.getItem(key())||'null');}catch(e){}return d&&d.v===1&&d.e?d:{v:1,e:[]};}
  function save(d){if(d.e.length>MAXE)d.e=d.e.slice(-MAXE);try{localStorage.setItem(key(),JSON.stringify(d));}catch(e){}}
  /* 使える問題の一覧 */
  function bank(){
    var out=[],Q=window.AQID||{};
    Object.keys(ITEMS).forEach(function(m){ITEMS[m].split(' ').forEach(function(s){
      var ex=[],id=s,k;
      for(;;){k=id.lastIndexOf('-');if(k>0&&M[id.slice(k+1)]){ex.push(id.slice(k+1));id=id.slice(0,k);}else break;}
      if(Q[id])out.push({id:id,m:m,ex:ex,q:Q[id]});
    });});
    CUSTOM.forEach(function(c,i){out.push({id:'mw-'+(i+1),m:c[0],ex:c[2]?[c[2]]:[],t:c[1]});});
    return out;
  }
  function textOf(it){if(it.t)return it.t;var q=it.q,v=q.vars&&q.vars.length?q.vars[Math.floor(Math.random()*(q.vars.length+1))]:null;return (v&&v.question)||q.question;}
  function stats(){   // 最近4週間
    var S={},P={},from=now()-28*86400,n=0,ok=0;
    load().e.forEach(function(e){if(e[0]<from)return;n++;ok+=e[2];var s=S[e[5]]=S[e[5]]||[0,0];s[0]++;s[1]+=e[2];if(!e[2]){var k=e[5]+'|'+e[4];P[k]=(P[k]||0)+1;}});
    return {S:S,P:P,n:n,ok:ok};
  }
  function pick(){
    var B=bank(),L={},td=dayOf(now()),st=stats().S,out=[],cnt={},used={};
    load().e.forEach(function(e){L[e[1]]=e;});   // 問題ごとの最後の記録
    function add(it){if(out.length>=N||used[it.id]||(cnt[it.m]||0)>=2)return;used[it.id]=1;cnt[it.m]=(cnt[it.m]||0)+1;out.push(it);}
    sh(B.filter(function(it){var e=L[it.id];return e&&!e[2]&&dayOf(e[0])<td;})).slice(0,3).forEach(add);   // 前にまちがえた問題（3問まで）
    B.map(function(it){
      var e=L[it.id],s=st[it.m],bad=s?1-(s[1]+1)/(s[0]+2):0.5,w=0.3+bad*2;   // まちがえやすい解き方ほど出やすい
      if(e)w*=Math.min(1,Math.max(0.02,(td-dayOf(e[0]))/14));                   // 最近出た問題は出にくい
      return {it:it,r:Math.pow(Math.random(),1/w)};
    }).sort(function(a,b){return b.r-a.r;}).forEach(function(x){add(x.it);});
    return sh(out);
  }
  function choices(it){
    var a=NEAR[it.m].split(' ').filter(function(k){return it.ex.indexOf(k)<0;}).slice(0,4),o=[a[0]].concat(sh(a.slice(1)));
    return sh([it.m].concat(o.slice(0,3)));
  }

  /* ---------- 画面 ---------- */
  var R=null,OV=null,TI=null;
  var BT='display:block;width:100%;border:none;border-radius:12px;padding:15px;font-size:17px;font-weight:800;font-family:inherit;cursor:pointer;';
  function ov(h){
    if(!OV){OV=document.createElement('div');OV.id='MWOV';OV.style.cssText='position:fixed;left:0;top:0;right:0;bottom:0;z-index:9000;background:var(--bg,#f5f4f0);color:var(--tx,#1a1917);overflow:auto;-webkit-overflow-scrolling:touch;padding:14px';document.body.appendChild(OV);}
    OV.innerHTML='<div style="max-width:680px;margin:0 auto">'+h+'</div>';OV.scrollTop=0;
  }
  function closeOv(){clearInterval(TI);if(OV&&OV.parentNode)OV.parentNode.removeChild(OV);OV=null;R=null;card();}
  function fire(n,d){try{document.dispatchEvent(new CustomEvent(n,{detail:d}));}catch(e){}}
  function start(){
    var qs=pick();if(!qs.length)return;
    R={qs:qs,i:0,ok:0,sess:qs,res:[]};show();
  }
  function show(){
    var it=R.qs[R.i];R.t0=Date.now();R.done=false;R.ch=choices(it);R.txt=textOf(it);
    var h='<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><b style="flex:1;font-size:16px">&#128269; 解き方みわけ　'+(R.i+1)+' / '+R.qs.length+'</b>'
      +'<span id="MWT" style="font-size:14px;color:var(--mt,#777)"></span><button type="button" id="MWX" style="border:1px solid #ccc;background:#fff;border-radius:8px;padding:6px 12px;font-family:inherit;font-size:13px">やめる</button></div>'
      +'<div style="background:#fff;border:1px solid #e5e3dc;border-radius:14px;padding:18px;font-size:18px;line-height:1.8;white-space:pre-wrap">'+esc(R.txt)+'</div>'
      +'<div style="font-size:14px;font-weight:700;margin:14px 2px 8px">計算はしないで、どの解き方かだけえらぼう</div><div id="MWC" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">';
    R.ch.forEach(function(k){h+='<button type="button" data-k="'+k+'" style="'+BT+'background:#fff;color:var(--tx,#222);border:2px solid #cfd8e6">'+M[k][0]+'</button>';});
    ov(h+'</div><div id="MWR"></div>');
    g('MWX').onclick=function(){if(R.i>0||R.done)fire('mw:finish',{sess:R.sess,complete:false});closeOv();};
    [].forEach.call(g('MWC').querySelectorAll('button'),function(b){b.onclick=function(){answer(b.getAttribute('data-k'));};});
    clearInterval(TI);var tick=function(){var e=g('MWT');if(!e||!R||R.done)return;var s=TGT-Math.floor((Date.now()-R.t0)/1000);e.textContent=s>0?'あと'+s+'秒':'めやすの時間をすぎたよ';e.style.color=s>0?'':'#b25e00';};tick();TI=setInterval(tick,500);
  }
  function answer(k){
    if(!R||R.done)return;R.done=true;clearInterval(TI);
    var it=R.qs[R.i],ok=k===it.m,sec=Math.min(999,Math.round((Date.now()-R.t0)/1000)),d=load();
    d.e.push([now(),it.id,ok?1:0,sec,k,it.m]);save(d);if(ok)R.ok++;R.res.push([it.m,k]);
    fire('mw:judge',{sess:R.sess,index:R.i,ok:ok,label:'解き方みわけ（算数）',item:{en:'解き方みわけ：'+M[it.m][0],ja:'えらんだ答え：'+M[k][0]}});
    [].forEach.call(g('MWC').querySelectorAll('button'),function(b){var x=b.getAttribute('data-k');b.style.cursor='default';
      if(x===it.m){b.style.background='#eaf5ee';b.style.borderColor='#1e7a3c';b.style.color='#155228';}
      else if(x===k){b.style.background='#fdeeee';b.style.borderColor='#c0392b';b.style.color='#c0392b';}else b.style.opacity='.45';});
    var h='<div style="background:'+(ok?'#eaf5ee':'#fff8e6')+';border-radius:12px;padding:14px 16px;margin:14px 0;font-size:16px;line-height:1.7"><b>'+(ok?'&#9989; そのとおり！':'&#10060; 正しくは「'+M[it.m][0]+'」')+'</b><br>'
      +'<b>'+M[it.m][0]+'のサイン</b>：'+M[it.m][1]+(ok?'':'<br><span style="color:#7a5b00"><b>'+M[k][0]+'のサイン</b>：'+M[k][1]+'</span>')+'</div>'
      +'<button type="button" id="MWN" style="'+BT+'background:#2558c8;color:#fff">'+(R.i<R.qs.length-1?'次へ →':'結果を見る →')+'</button>';
    g('MWR').innerHTML=h;g('MWN').onclick=function(){R.i++;if(R.i<R.qs.length)show();else finish();};
    try{g('MWN').scrollIntoView({block:'nearest'});}catch(e){}
  }
  function finish(){
    fire('mw:finish',{sess:R.sess,complete:true});
    var bad=R.res.filter(function(x){return x[0]!==x[1];}),h='<div style="text-align:center;padding:20px 0"><div style="font-size:15px">&#128269; 解き方みわけ</div><div style="font-size:44px;font-weight:900">'+R.ok+' / '+R.qs.length+'</div><div style="font-size:17px;font-weight:700">'
      +(bad.length===0?'全部みわけられた！':R.ok>=R.qs.length*0.7?'いい感じ！':'サインをおぼえて、また明日やろう')+'</div></div>';
    if(bad.length){var s={};h+='<div style="background:#fff;border-radius:14px;padding:14px 16px;font-size:15px;line-height:1.7"><b>おぼえたいサイン</b>';
      bad.forEach(function(x){if(s[x[0]])return;s[x[0]]=1;h+='<div style="margin-top:8px"><b>'+M[x[0]][0]+'</b>：'+M[x[0]][1]+'</div>';});h+='</div>';}
    ov(h+'<button type="button" id="MWE" style="'+BT+'background:#1e7a3c;color:#fff;margin-top:16px">おわり</button>');g('MWE').onclick=closeOv;
  }
  /* ホームのカード */
  function card(){
    var sr=g('SRCARD');if(!sr||!window.AQ||!AQ.length)return;var c=g('MWCARD');
    if(!c){c=document.createElement('div');c.id='MWCARD';c.style.cssText='background:#fff;border:2px solid #2558c8;border-radius:12px;padding:12px 14px;margin:0 0 14px;display:flex;align-items:center;gap:12px';sr.parentNode.insertBefore(c,sr.nextSibling);}
    var td=dayOf(now()),n=0,o=0;load().e.forEach(function(e){if(dayOf(e[0])===td){n++;o+=e[2];}});
    c.innerHTML='<div style="flex:1;line-height:1.5"><b style="font-size:15px">&#128269; 解き方みわけ（算数）</b><div style="font-size:12px;color:var(--mt)">計算なし・10問・3〜4分。どの解き方かだけをえらぶ'+(n?'<br><b style="color:var(--gntx)">今日 '+o+'/'+n+'問 正解</b>':'')+'</div></div>'
      +'<button type="button" id="MWGO" style="border:none;border-radius:10px;background:#2558c8;color:#fff;font-size:15px;font-weight:800;padding:12px 18px;font-family:inherit;cursor:pointer">スタート</button>';
    g('MWGO').onclick=start;
  }
  /* 履歴（保護者用） */
  function hist(){
    var hl=g('HL');if(!hl)return;var c=g('MWHIST'),s=stats();
    if(!c){c=document.createElement('div');c.id='MWHIST';c.className='card';c.style.marginBottom='12px';hl.parentNode.insertBefore(c,hl);}
    var h='<div class="lbl">解き方みわけ（この4週間）</div>';
    if(!s.n){c.innerHTML=h+'<div style="font-size:13px;color:var(--mt)">ホームの「解き方みわけ」をやると、ここに結果が出ます。</div>';return;}
    h+='<div style="font-size:14px;line-height:1.7">'+s.n+'問中 '+s.ok+'問正解（'+Math.round(s.ok/s.n*100)+'%）';
    var w=Object.keys(s.S).filter(function(k){return M[k]&&s.S[k][0]>=3&&s.S[k][1]/s.S[k][0]<0.7;}).sort(function(a,b){return s.S[a][1]/s.S[a][0]-s.S[b][1]/s.S[b][0];}).slice(0,4);
    if(w.length)h+='<br><b>見分けにくい解き方</b>：'+w.map(function(k){return M[k][0]+'（'+s.S[k][1]+'/'+s.S[k][0]+'）';}).join('、');
    var p=Object.keys(s.P).filter(function(k){return s.P[k]>=2;}).sort(function(a,b){return s.P[b]-s.P[a];}).slice(0,3);
    if(p.length)h+='<br><b>よくまちがえる組</b>：'+p.map(function(k){var x=k.split('|');return M[x[0]][0]+'を'+M[x[1]][0]+'と思う（'+s.P[k]+'回）';}).join('、');
    c.innerHTML=h+'</div>';
  }
  function safe(f){try{f();}catch(e){if(window.console)console.log('miwake',e);}}
  ['shP','setProf','rnW'].forEach(function(n){var o=window[n];if(typeof o!=='function')return;window[n]=function(a){var r=o.apply(this,arguments);safe(card);if(n==='shP'&&a===3||n==='setProf')safe(hist);return r;};});
  window.MIWAKE={start:start,bank:bank,choices:choices,pick:pick,text:textOf,M:M,_R:function(){return R;}};
})();
