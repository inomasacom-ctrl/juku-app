/* ===== 長文を紙で読む（yomi.js） =====
   index.html で miwake.js のあと・study_sync.js の前に1行で読み込む。古い iPad でも動くよう ES5 だけで書いている。
   ・ホームのカード（#YCARD）：長文をえらぶ → 「印刷する」／「答えを入れる」
   ・印刷：本文＋設問＋下書きらん＋問いかけ。A4たて・縦書き・2段。答えは印刷しない。1枚目に目標時間・のびてもここまでの時間と、時刻を書くらんつき（v3）
   ・答えを入れる：SE.qs にその長文の設問を入れて始める。SE.qs._yomi={id,t,say} が目印
     紙で解くので、この間は tmMode() が 'off' を返す（時間オーバーにしない）
   ・記述の設問には「紙に書いた → 答え合わせへ」ボタンを出す（打ち直さずに、模範解答とチェック項目へ進む。v2）
   ・印刷の全ページの下に「線を引く所・ペンの色」、答え合わせのあとに「ここに線を引けていたらいいよ」を出す（v4）
     引く所は LINES（設問id → [[本文の引用, 理由]…]）。questions.json の設問に lines を付ければ、そちらを使う
   ・最後の設問のあと、shR の前に「まとめタイム」（◎／△／今日はとばす）
   ・保存キー jym3_{学習者}：{v:1, d:{passage_id:[日付, 正解数, 問数, '◎'|'△'|'']}}（同期に自動で入る）
   ・印刷した回数（v5）：同じキーの p:{passage_id:[回数, 最後の日付]}。「印刷する」を押した回数で、やめても数えるので －／＋ で直せる
   ・使っている本体の関数・変数：SE・shP・rnQ・shR・tmMode・stpT・SERNM・AQ・PROF・ge
   ・長文の設問は、画面で選択肢を並べかえない（本体 chPrep の passage_id の条件）。この条件をなくすと、紙と画面の記号がずれる */
(function(){
  'use strict';
  var VER='5';
  /* 1段の大きさ（mm）。端末の余白が大きくても入るよう、A4より小さめ */
  var W=158,H=106,HEAD=12,GAP=6,FOOT=13,FS=12,LH=1.75;
  function g(i){return document.getElementById(i);}
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function P(){return window.PROF===2?2:1;}
  function today(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}
  function load(){var o=null;try{o=JSON.parse(localStorage.getItem('jym3_'+P())||'null');}catch(e){}if(!o||o.v!==1||!o.d)o={v:1,d:{}};
    if(!o.p){   /* 回数を数える前に印刷ずみの長文（学習者1・第17回の3つ）。読むだけでは保存しない（開いただけで同期に「勉強した」と思わせないため） */
      o.p={};if(P()===1){o.p['ko-4ge-17-01']=[1,''];o.p['ko-4ge-17-02']=[1,''];o.p['k17-mono-01']=[1,''];}
    }
    return o;}
  function save(o){try{localStorage.setItem('jym3_'+P(),JSON.stringify(o));}catch(e){}}

  function pcnt(o,id){return (o.p[id]&&o.p[id][0])||0;}
  function padd(id,n){   /* 印刷した回数を n 回ふやす（へらす） */
    var o=load(),c=Math.max(0,pcnt(o,id)+n);
    if(c)o.p[id]=[c,n>0?today():(o.p[id][1]||'')];else delete o.p[id];
    save(o);
  }

  /* ---------- 長文の一覧 ---------- */
  var SORD={'上':1,'下':2,'5上':3,'5下':4};
  function list(){
    var AQ=window.AQ||[],M={},out=[],i,q;
    var SN=window.SERNM||{};
    for(i=0;i<AQ.length;i++){q=AQ[i];if(!q.passage_id||!q.passage||!SN[q.series])continue;
      if(!M[q.passage_id]){M[q.passage_id]={id:q.passage_id,t:q.passage_title||'長文',th:q.passage_theme||'',sr:q.series,k:q.kai,diff:q.diff,qs:[]};out.push(M[q.passage_id]);}
      M[q.passage_id].qs.push(q);}
    for(i=0;i<out.length;i++)out[i].qs.sort(function(a,b){return (a.qno||0)-(b.qno||0);});
    out.sort(function(a,b){var x=(SORD[b.sr]||0)-(SORD[a.sr]||0);if(x)return x;if(b.k!==a.k)return b.k-a.k;return a.id<b.id?-1:1;});
    return out;
  }
  function find(id){var L=list();for(var i=0;i<L.length;i++)if(L[i].id===id)return L[i];return null;}
  function kind(p){var s=p.th+' '+(p.qs[0]&&p.qs[0].unit||'');if(/詩/.test(s))return 'shi';if(/説明|論説/.test(s))return 'set';return 'mono';}
  var SAY={
    mono:'この話で、中心になる人物の気持ちはどう変わった？ きっかけになった出来事といっしょに、おうちの人に説明しよう。',
    set:'筆者がいちばん言いたいことは何？ そう言える理由（例）を一つあげて、おうちの人に説明しよう。',
    shi:'作者がいちばん伝えたいことは何？ どの言葉からそう思ったかもあわせて、おうちの人に説明しよう。'
  };

  /* 時間（分）：のびても＝設問の目安（time）の合計。目標＝標準はその8割、S は9割。早くなったら TG を小さくする */
  var TG={std:0.8,s:0.9};
  function tgt(p){
    var t=0;for(var i=0;i<p.qs.length;i++)t+=(+p.qs[i].time||180);
    var mx=Math.floor(t/60),r=/^S/.test(p.diff||'')?TG.s:TG.std;
    return {g:Math.floor(mx*r+0.4),m:mx};
  }

  /* ---------- ホームのカード ---------- */
  function card(){
    var sr=g('SRCARD');if(!sr)return;
    var L=list();if(!L.length)return;
    var c=g('YCARD');
    if(!c){
      c=document.createElement('div');c.id='YCARD';c.className='card';c.style.marginBottom='12px';
      var after=sr.nextSibling;
      sr.parentNode.insertBefore(c,after);
      c.innerHTML='<div class="lbl">&#128196; 長文を紙で読む（印刷して解く）</div>'
        +'<select id="YSEL" style="width:100%;margin-bottom:8px"></select>'
        +'<div id="YINFO" style="font-size:13px;color:var(--mt);margin-bottom:8px;min-height:18px"></div>'
        +'<div style="display:flex;gap:8px">'
        +'<button type="button" id="YPR" class="srbtn" style="flex:1">&#128424; 印刷する</button>'
        +'<button type="button" id="YANS" class="srbtn" style="flex:1">&#9999;&#65039; 答えを入れる</button></div>'
        +'<div style="font-size:12px;color:var(--mt);margin-top:8px;line-height:1.6">紙で解いたら「答えを入れる」で答え合わせ。紙の記号（ア〜エ）と画面の記号は同じです。時間は時計で計ろう（目標は1枚目に印刷されます）。</div>';
      g('YPR').onclick=function(){var p=find(g('YSEL').value);if(p)print1(p);};
      g('YANS').onclick=function(){var p=find(g('YSEL').value);if(p)start(p);};
      g('YSEL').onchange=info;
    }
    var sel=g('YSEL'),cv=sel.value,O=load(),R=O.d,h='',lastK=null,open=false;
    for(var i=0;i<L.length;i++){var p=L[i],key=p.sr+'|'+p.k;
      if(key!==lastK){if(open)h+='</optgroup>';h+='<optgroup label="'+esc((window.SERNM[p.sr]||p.sr)+' 第'+p.k+'回')+'">';open=true;lastK=key;}
      var r=R[p.id];
      h+='<option value="'+esc(p.id)+'">'+(r?'✓ ':'')+(pcnt(O,p.id)?'\uD83D\uDDA8'+pcnt(O,p.id)+'回 ':'')+esc(p.t)+'（'+esc(p.diff)+'）</option>';}
    if(open)h+='</optgroup>';
    sel.innerHTML=h;
    if(cv&&find(cv))sel.value=cv;
    info();
  }
  function info(){
    var el=g('YINFO'),p=find(g('YSEL').value);if(!el||!p)return;
    var O=load(),r=O.d[p.id],k=kind(p),n=pcnt(O,p.id),pd=n&&O.p[p.id][1];
    el.innerHTML=esc({mono:'物語',set:'説明文',shi:'詩'}[k])+'・設問'+p.qs.length+'問・目標'+tgt(p).g+'分（のびても'+tgt(p).m+'分）'
      +(r?'　前回 '+esc(r[0].slice(5).replace('-','/'))+'：'+r[1]+'/'+r[2]+'問 正解'+(r[3]?'・説明'+r[3]:''):'　まだ解いていません')
      +'<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><b style="color:'+(n?'#1f7a4d':'var(--mt)')+'">&#128424; '+(n?'印刷 '+n+'回'+(pd?'（最後 '+(+pd.slice(5,7))+'/'+(+pd.slice(8))+'）':''):'まだ印刷していません')+'</b>'
      +'<span style="margin-left:auto;font-size:12px">回数を直す</span><button type="button" data-n="-1" aria-label="印刷の回数を1へらす">－</button><button type="button" data-n="1" aria-label="印刷の回数を1ふやす">＋</button></div>';
    var bs=el.querySelectorAll('button');
    for(var i=0;i<bs.length;i++){
      bs[i].style.cssText='width:36px;height:32px;border:1.5px solid #bbb;border-radius:8px;background:#fff;color:#333;font-size:16px;font-weight:700;font-family:inherit;cursor:pointer';
      bs[i].onclick=function(){padd(p.id,+this.getAttribute('data-n'));card();};
    }
  }

  /* ---------- 答えを入れる ---------- */
  function start(p){
    var qs=p.qs.slice();
    qs._yomi={id:p.id,t:p.t,say:'',k:kind(p)};
    window.SE={qs:qs,idx:0,res:[],done:false,sel:null,subs:null};
    var cs=document.querySelectorAll('.wc');for(var i=0;i<cs.length;i++)cs[i].classList.remove('on');
    shP(1);rnQ();
  }
  function isY(){var S=window.SE;return !!(S&&S.qs&&S.qs._yomi);}
  if(typeof window.tmMode==='function'){
    var tm0=window.tmMode;
    window.tmMode=function(){try{if(isY()&&g('PG1')&&g('PG1').classList.contains('on'))return 'off';}catch(e){}return tm0.apply(this,arguments);};
  }

  /* ---------- 記述：打ち直さずに答え合わせへ ---------- */
  function paperBtn(){
    var S=window.SE,q=isY()&&S.qs[S.idx],qi=g('QI');
    if(!q||!qi||g('YPAPER')||q.fmt==='choice'||q.nuki)return;
    if(!(q.rubric&&q.rubric.length)&&!(typeof window.isDesc==='function'&&window.isDesc(q.answer)))return;
    var b=document.createElement('button');b.type='button';b.id='YPAPER';
    b.style.cssText='display:block;width:100%;margin-top:10px;padding:13px 10px;border-radius:10px;border:none;background:#2bb673;color:#fff;font-size:16px;font-weight:700;font-family:inherit;cursor:pointer';
    b.innerHTML='&#9999;&#65039; 紙に書いた → 答え合わせへ';
    b.onclick=function(){
      if(S.done)return;
      var t=qi.querySelectorAll('textarea');
      for(var i=0;i<t.length;i++)if(!t[i].value.replace(/\s/g,''))t[i].value='（紙に書きました）';
      b.style.display='none';
      window.chkA();
    };
    qi.appendChild(b);
  }
  if(typeof window.rnQ==='function'){
    var rnQ0=window.rnQ;
    window.rnQ=function(){try{unmark();}catch(e){}var r=rnQ0.apply(this,arguments);try{paperBtn();}catch(e){}return r;};
  }

  /* ---------- ここに線を引けていたらいいよ（答え合わせのあと） ---------- */
  var LINES={"ko-4ge-11-01-q1":[["新しい時計のほうが便利なのは、ぼくにもわかっていた","はずかしくなった理由"],["少しだけ恥ずかしいような気持ちになって","気持ちの言葉"]],
    "ko-4ge-11-01-q2":[["これは古い型だから、","「だから」「から」は理由の合図"]],
    "ko-4ge-11-01-q3":[["この時計と一緒に時間を刻んできたあかし","傷がもつ意味"]],
    "ko-4ge-11-01-q4":[["身の回りのものにこめられた時間や思いに目を向けられる人になりたい","最後の気づき＝主題"]],
    "ko-4ge-11-01-q5":[["そこにこめられた人の思いまで消えてしまう気がするんだ","理由の1つめ"],["わしはその橋渡しができただけで","理由の2つめ"]],
    "ko-4ge-11-02-q1":[["ほめられたいだけなんじゃないか","リョウの決めつけ"]],
    "ko-4ge-11-02-q2":[["手は寒さで真っ赤になり","原因の「で」"]],
    "ko-4ge-11-02-q3":[["ぼく自身の心が、そういう損得ばかりで動いていたからかもしれない","はずかしくなった理由"]],
    "ko-4ge-11-02-q4":[["だれかのために動けたことが、不思議と誇らしかった","最後の気持ち＝主題"]],
    "ko-4ge-11-02-q5":[["ほめられるためにやってるんじゃないよ","視点①ほめられる"],["けがをしないで家に帰れたら、それでいいんだ","視点②安全"]],
    "ko-4ge-12-01-q1":[["十月の初めから一日も欠かさず","人がらが出る行動"],["その目はまっすぐで、どこか静かな強さがあった","人がらが出る様子"]],
    "ko-4ge-12-01-q3":[["毎朝、三周のタイムを計ってノートにつけてるんだ","きのうの自分とくらべる行動"]],
    "ko-4ge-12-01-q4":[["きのうより一秒でも速く走れたら、それはぼくにとってりっぱな勝ち","カナタの考え方＝主題"]],
    "ko-4ge-12-01-q5":[["もうがんばるだけむだじゃん","変わる前"],["「シュンに勝つこと」ばかりに気をとられて","変わる前"],["今日からいっしょに走っていいか","変わったあと"]],
    "ko-4ge-12-02-q1":[["だれよりも深い敬意と優しさを持っているからこそ","佐伯さんの本当の人がら"]],
    "ko-4ge-12-02-q2":[["水につけてやれば、","条件を表す「ば」"]],
    "ko-4ge-12-02-q3":[["けがはなかったかい？","先に心配したこと"],["人間が勝手に決めて捨てちゃいけないんだ","佐伯さんの考え"]],
    "ko-4ge-12-02-q4":[["目立つ花だけがえらいわけじゃない","考え①"],["人間が勝手に決めて捨てちゃいけないんだ","考え②。2つに共通するのが主題"]],
    "ko-4ge-12-02-q5":[["花壇全体を支えているのは、だれも足を止めない地味な草や小さな花なんだ","反対した理由"],["賞をとるために、そういう草を全部引きぬくようなまねは","反対していること"]],
    "ko-4ge-13-01-q1":[["考える時間をこれからも大切にすべきである","はじめの結論"],["これからも大切にしていくべきなのである","最後の結論。2か所あれば双括型"]],
    "ko-4ge-13-01-q2":[["大きな落とし穴がある","よい点から悪い点に変わる所"]],
    "ko-4ge-13-01-q3":[["自分の頭で筋道を組み立てる力が少しずつ弱くなってしまう","例のあとのまとめ"]],
    "ko-4ge-13-01-q4":[["便利な道具をすべてやめて昔の暮らしに戻る必要はない","選択肢アを消せる文"],["これからも大切にしていくべきなのである","筆者の結論"]],
    "ko-4ge-13-01-q5":[["マニュアルのない場面で役立つ応用する力を育ててくれる","「だが」のあとの理由"]],
    "ko-4ge-13-02-q1":[["本当の力を伸ばすいちばんの近道だ","結論。最後だけにあれば尾括型"]],
    "ko-4ge-13-02-q2":[["ミスをしないことが高得点や勝利、安心につながる","「しかし」の前"],["まちがいは決して避けるべき敵ではない","「しかし」のあと"]],
    "ko-4ge-13-02-q3":[["自分の頭で確かめ直したときに初めて","研究から分かること"],["原因に気づければ","例から分かること。同じ内容"]],
    "ko-4ge-13-02-q4":[["大切な手がかりとして正面から向き合うことこそが","筆者の結論"]],
    "ko-4ge-13-02-q5":[["記憶や理解を深く作り直すスイッチが入るからだ","4段落の理由"],["だれよりも親切に教えてくれる貴重な道しるべ","6段落の理由"]],
    "ko-4ge-14-01-q1":[["学校全体の運営をスムーズに進めるためには","Aの話題"],["安心感と、遊びから学びへの心の切り替え","Bの話題"]],
    "ko-4ge-14-01-q2":[["押しつけのように見えるものの、","逆接の「ものの」"]],
    "ko-4ge-14-01-q3":[["どうしても一分、二分と細かな遅れが生じてしまう","Aの理由"]],
    "ko-4ge-14-01-q4":[["だれもが同じタイミングで","Bの理由"],["安心感と、遊びから学びへの心の切り替え","Bの理由"]],
    "ko-4ge-14-01-q5":[["学校全体の運営をスムーズに進めるためには","Aが守るもの"],["安心感と、遊びから学びへの心の切り替え","Bが守るもの"]],
    "ko-4ge-14-02-q1":[["未来へ命をつなぐ「種の保存」","新しい役割①"],["命のつながりについて学ぶ「環境教育の場」","新しい役割②"]],
    "ko-4ge-14-02-q2":[["第一に考えるべきだと知りながら、","逆接の「ながら」"]],
    "ko-4ge-14-02-q3":[["同時に失われてしまうだろう","なくしたらどうなるか"]],
    "ko-4ge-14-02-q4":[["自然とともに生きる責任を学ぶ場所として進化し続けること","筆者の結論"]],
    "ko-4ge-14-02-q5":[["見物するための娯楽施設ではなく","これまでの見方"],["自然とともに生きる責任を学ぶ場所として","これからの役割"]],
    "ko-4ge-16-01-q1":[["これから何かを「かいていく」場所として見ているから","ノートにたとえた理由"]],
    "ko-4ge-16-01-q2":[["この一行からわかるからだ","「からだ」は理由の合図"]],
    "ko-4ge-16-01-q3":[["言いかえれば、","すぐあとに答えがある合図"]],
    "ko-4ge-16-01-q4":[["気にかかる相手として見ていること","筆者の考え"],["書かれていないからこそ、読者は","筆者の考え"]],
    "ko-4ge-16-01-q5":[["そっと見守ろうとするやさしい気持ち","行動にこめた気持ち"]],
    "ko-4ge-16-02-q1":[["冬芽のことだと考えられる","「こぶし」の正体"],["ぎゅっとにぎった子どもの手に重ねた","たとえの説明"]],
    "ko-4ge-16-02-q2":[["言葉で説明する必要がないからだ","「というのも」と組になる理由の合図"]],
    "ko-4ge-16-02-q3":[["冬の木は、いわば","言いかえの合図"]],
    "ko-4ge-16-02-q4":[["見えないところで次の力はたくわえられている","「しかし」のあと＝筆者の考え"]],
    "ko-4ge-16-02-q5":[["目に見えないところで春の準備をしっかり進めている","木のこと"],["見えないところで次の力はたくわえられている","人のこと"]],
    "ko-4ge-17-01-q1":[["伴奏はきっと自分だと、心のどこかで思っていた","力が入らなかった理由"]],
    "ko-4ge-17-01-q2":[["しかも去年は市のコンクールで賞ももらった","「しかも」はつけ加えの合図"]],
    "ko-4ge-17-01-q3":[["譜面台の楽譜には、","楽譜の様子が書いてある所"]],
    "ko-4ge-17-01-q4":[["同じ四小節を、何度も何度もくり返している","人がらが出る行動"],["ちょっと聞いてもいい？","人がらが出る言葉"]],
    "ko-4ge-17-01-q5":[["その手には少しも力が入っていなかった","はじめの拍手"],["みんなの歌を支えることを考えて練習してきたのだ","気持ちが変わった理由"]],
    "ko-4ge-17-02-q1":[["おばあちゃんばっかり損してるよ","ユイの不満"]],
    "ko-4ge-17-02-q2":[["ほおをさすばかりでなく、","「ばかりでなく」はつけ加えの合図"]],
    "ko-4ge-17-02-q3":[["お返しがほしくてかいてたわけじゃないよ","このすぐあとに大切な考えが出る"]],
    "ko-4ge-17-02-q4":[["こんなときくらい、お返しさせてもらわんと","親切が返ってきた所"]],
    "ko-4ge-17-02-q5":[["お返しがほしくてかいてたわけじゃないよ","見返りを求めない人がら"],["近所の子どもたちが学校へ向かう道でもあったのだ","みんなのためだったと気づく所"]],
    "ko-4ge-18-01-q1":[["作った人の「ある思い」がかくれている","文章の話題"]],
    "ko-4ge-18-01-q2":[["あるいは左きき用のはさみをさがすか","「あるいは」はどちらかを選ぶ合図"]],
    "ko-4ge-18-01-q3":[["また、切りこみは開け口の反対側についているので","「また」のあとに2つめの役目"]],
    "ko-4ge-18-01-q4":[["どのようにして生まれたのだろうか","問いかけ＝話が変わる合図"]],
    "ko-4ge-18-01-q5":[["人と人とが何かをやりとりするすべての場面で大切なこと","最後の段落の結論"]],
    "ko-4ge-18-02-q1":[["立ち寄った人は、二十四種類の日のほうが多かった","結果①"],["六種類の日のほうがずっと高かった","結果②"]],
    "ko-4ge-18-02-q2":[["青いシャツにするか、","2つから選ぶ形"]],
    "ko-4ge-18-02-q3":[["選ぶ前から心の中にうかんでくる","設問と同じ言葉。答えはこの前"]],
    "ko-4ge-18-02-q4":[["どのように付き合っていけばよいのだろうか","筆者の問い"],["自分のものさしで「これだ」と決められる力こそが","問いの答え＝要旨"]],
    "ko-4ge-18-02-q5":[["迷う時間も短くなる","よい点①"],["「ほかのほうがよかった」と思うことも少ない","よい点②"]],
    "k16-shi-01-q1":[["夕やけが　校庭を","場面が変わる所"]],
    "k16-shi-01-q2":[["ぐにゃりと　ねむった","なわを人のように書いた言葉"]],
    "k16-shi-01-q3":[["いつも　ここで　ひっかかる","くやしさの理由"],["もういっかいだけ","くり返しの言葉"]],
    "k16-shi-01-q4":[["……三十一！","「……」と「！」のちがい"]],
    "k16-shi-01-q5":[["ぐにゃりと　ねむった","前の気持ち"],["ぐるんと　ひとまわり　わらった","あとの気持ち"]],
    "k17-mono-01-q1":[["千夏は前を向いたまま、ぱちぱちと手をたたいていた","本心が分からない様子"]],
    "k17-mono-01-q2":[["みんなそう思っている","立ち上がれない理由"]],
    "k17-mono-01-q3":[["くやしいよ。すっごく。","正直な気持ち"]],
    "k17-mono-01-q4":[["ここに来るって信じて待つの","ふり返らない理由"]],
    "k17-mono-01-q5":[["くやしいよ。すっごく。","正直な人がら"],["先生にかりてきた","友だちのための行動"]],
    "k17-mono-01-q6":[["わたしの方が先にそらしてしまう","はじめの気持ち"],["ここに来る。必ず来る。","終わりの気持ち"]],
    "k17-mono-01-q7":[["千夏とうまく話せなくなった","はじめの二人"],["手のひらと手のひらを打ち合わせた","終わりの二人"]]};
  function asks(q){   /* 設問の中の、線を引きたい指示 */
    var t=String(q.question||''),o=[],m,re=[/[0-9０-９〇一二三四五六七八九十]+[〜～]?[0-9０-９]*字(?:以内|程度)?/,/文末は「[^」]*」(?:または「[^」]*」)?/,/「[^」]{1,8}」という言葉を使って|「[^」]*」と?「?[^」]*」?の2つの視点/,/結びつけて【いない】もの|いないもの|ふさわしくないもの/,/【すべて】|すべて組み合わせた/,/二つ選び/,/【[0-9]段落】(?:と【[0-9]段落】)?の内容/];
    for(var i=0;i<re.length;i++){m=re[i].exec(t);if(m)o.push(m[0].replace(/[【】]/g,''));}
    return o.slice(0,3);
  }
  function unmark(){
    var b=g('PSG'),m=b?b.querySelectorAll('mark.ylm'):[];
    for(var i=0;i<m.length;i++){var p=m[i].parentNode;while(m[i].firstChild)p.insertBefore(m[i].firstChild,m[i]);p.removeChild(m[i]);p.normalize();}
  }
  function mark(t){   /* 画面の本文にも緑の線を出す */
    var x=document.querySelector('#PSG .psgx');if(!x)return null;
    var w=document.createTreeWalker(x,NodeFilter.SHOW_TEXT,null,false),n;
    while((n=w.nextNode())){
      var i=n.nodeValue.indexOf(t);if(i<0)continue;
      var r=n.splitText(i);r.splitText(t.length);
      var k=document.createElement('mark');k.className='ylm';
      k.style.cssText='background:#e3f7ec;color:inherit;border-bottom:3px solid #2bb673';
      r.parentNode.insertBefore(k,r);k.appendChild(r);return k;
    }
    return null;
  }
  function lineTips(){
    var S=window.SE,q=isY()&&S.qs[S.idx],ra=g('RA'),ex=ra&&ra.querySelector('.exp');
    if(!q||!ex||g('YLINE'))return;
    var L=q.lines||LINES[q.id]||[],A=asks(q);if(!L.length&&!A.length)return;
    unmark();
    var h='<div style="font-weight:700;margin-bottom:4px">&#9999;&#65039; ここに線を引けていたらいいよ</div>',first=null;
    for(var i=0;i<L.length;i++){
      var k=mark(L[i][0]);if(k&&!first)first=k;
      h+='<div style="margin:6px 0"><span style="border-bottom:3px solid #2bb673">'+esc(L[i][0])+'</span><br><span style="font-size:13px;color:#4a6b58">→ '+esc(L[i][1])+'</span></div>';
    }
    if(A.length)h+='<div style="margin-top:8px;font-size:14px"><b>設問：</b>'+A.map(function(a){return '<span style="border-bottom:3px solid #f5a623">'+esc(a)+'</span>';}).join('　')+'</div>';
    h+='<div style="font-size:12px;color:#777;margin-top:8px">紙を見て、引けていなかったら赤で線をたそう。</div>';
    var d=document.createElement('div');d.id='YLINE';
    d.style.cssText='background:#f3fbf6;border:1.5px solid #a9dcc0;border-radius:10px;padding:12px 14px;margin:10px 0;font-size:15px;line-height:1.7';
    d.innerHTML=h;ex.parentNode.insertBefore(d,ex.nextSibling);
    var b=g('PSG');   /* 横ならびのときだけ、本文をその場所まで動かす */
    if(first&&b&&b.getAttribute('data-w')==='1'){
      var c=first.parentNode;while(c&&c!==document.body&&!(c.scrollHeight>c.clientHeight+4&&/auto|scroll/.test(getComputedStyle(c).overflowY)))c=c.parentNode;
      if(c&&c!==document.body&&(c===b||b.contains(c)))c.scrollTop+=first.getBoundingClientRect().top-c.getBoundingClientRect().top-c.clientHeight/3;
    }
  }
  if(typeof window.renderRes==='function'){
    var rr0=window.renderRes;
    window.renderRes=function(){var r=rr0.apply(this,arguments);try{lineTips();}catch(e){}return r;};
  }

  /* ---------- まとめタイム（shR の前） ---------- */
  if(typeof window.shR==='function'){
    var shR0=window.shR;
    window.shR=function(){
      var S=window.SE,self=this,args=arguments;
      if(!isY()||S.qs._yomi.done)return shR0.apply(self,args);
      var y=S.qs._yomi;
      try{stpT();}catch(e){}
      var ov=document.createElement('div');ov.id='YSUM';
      ov.style.cssText='position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,.45);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px';
      var b='padding:12px 10px;border-radius:10px;font-size:15px;font-weight:700;font-family:inherit;cursor:pointer;';
      ov.innerHTML='<div style="background:#fff;border-radius:14px;max-width:460px;width:100%;padding:18px 16px;line-height:1.7">'
        +'<div style="font-size:17px;font-weight:700;margin-bottom:6px">&#128483; まとめタイム</div>'
        +'<div style="font-size:15px;margin-bottom:10px">'+esc(SAY[y.k])+'</div>'
        +'<div style="font-size:12px;color:#777;margin-bottom:10px">説明を聞いたら、おうちの人がえらんでください。</div>'
        +'<div style="display:flex;flex-direction:column;gap:8px">'
        +'<button type="button" data-v="◎" style="'+b+'border:none;background:#2bb673;color:#fff">◎ 自分の言葉で説明できた</button>'
        +'<button type="button" data-v="△" style="'+b+'border:none;background:#f5a623;color:#fff">△ 少しだけ・本文を見ながら</button>'
        +'<button type="button" data-v="" style="'+b+'border:1.5px solid #bbb;background:#fff;color:#555">今日はとばす</button></div></div>';
      document.body.appendChild(ov);
      var bs=ov.querySelectorAll('button');
      for(var i=0;i<bs.length;i++)bs[i].onclick=function(){
        y.say=this.getAttribute('data-v');y.done=true;
        var c=0;for(var j=0;j<S.res.length;j++)if(S.res[j])c++;
        var o=load();o.d[y.id]=[today(),c,S.qs.length,y.say];save(o);
        if(ov.parentNode)ov.parentNode.removeChild(ov);
        shR0.apply(self,args);
      };
    };
  }

  /* ---------- 印刷 ---------- */
  var CSS='#YPRINT{position:absolute;left:-10000px;top:0;width:'+W+'mm;background:#fff;color:#000}'
    +'#YPRINT .yp{width:'+W+'mm;height:'+(HEAD+H*2+GAP+2+FOOT)+'mm;overflow:hidden;page-break-after:always;break-after:page;position:relative}'
    +'#YPRINT .yp.last{page-break-after:auto;break-after:auto}'
    +'#YPRINT .yh{height:'+HEAD+'mm;font-size:10pt;display:flex;align-items:flex-end;justify-content:space-between;border-bottom:1px solid #000;padding-bottom:1mm;box-sizing:border-box;font-family:sans-serif}'
    +'#YPRINT .yh span{white-space:nowrap;overflow:hidden}'
    +'#YPRINT .yh b{font-size:10.5pt}'
    +'#YPRINT .yp.first .yh{height:6mm;border-bottom:none}'
    +'#YPRINT .ytm{height:'+(HEAD+8-6)+'mm;box-sizing:border-box;display:flex;border:1.5px solid #000;font-family:sans-serif;color:#000}'
    +'#YPRINT .ytm>div{flex:1;box-sizing:border-box;padding:1mm 1.5mm;border-left:1px solid #000;text-align:center;white-space:nowrap;overflow:hidden;font-size:9pt;line-height:1.35}'
    +'#YPRINT .ytm>div:first-child{border-left:none}'
    +'#YPRINT .ytm .big{flex:2}'
    +'#YPRINT .ytm b{font-size:12pt}'
    +'#YPRINT .ytm small{font-size:7.5pt}'
    +'#YPRINT .yd{width:'+W+'mm;height:'+H+'mm;margin-top:'+(GAP/2)+'mm;overflow:hidden;writing-mode:vertical-rl;-webkit-writing-mode:vertical-rl;-ms-writing-mode:tb-rl;'
    +'font-size:'+FS+'pt;line-height:'+LH+';font-family:"Hiragino Mincho ProN","Yu Mincho","YuMincho","Noto Serif JP","Noto Serif CJK JP","MS Mincho",serif;box-sizing:border-box}'
    +'#YPRINT .yd+.yd{border-top:1px dashed #999;padding-top:0}'
    +'#YPRINT .ytx{white-space:pre-wrap}'
    +'#YPRINT .ytt{font-weight:bold;font-size:'+(FS+2)+'pt;margin-left:4mm}'
    +'#YPRINT .yq{margin-right:4mm}'
    +'#YPRINT .yq .yqt{font-weight:bold}'
    +'#YPRINT .yc{padding-top:1em}'
    +'#YPRINT .ya{margin-left:5mm}'
    +'#YPRINT .yab{margin-left:2mm;border:1px solid #555;height:'+(H-4)+'mm;box-sizing:border-box;'
    +'background-image:repeating-linear-gradient(to left,transparent 0,transparent 8.6mm,#bbb 8.6mm,#bbb 9mm)}'
    +'#YPRINT .yp.first .yd{height:'+(H-4)+'mm}#YPRINT .yp.first .yab{height:'+(H-8)+'mm}'
    +'#YPRINT .yft{position:absolute;left:0;right:0;bottom:0;height:'+FOOT+'mm;box-sizing:border-box;border-top:1px solid #000;padding-top:.6mm;font-family:sans-serif;font-size:9pt;line-height:1.3;white-space:nowrap;overflow:hidden;color:#000}'
    +'#YPRINT .yal{font-size:9pt;color:#444}'
    +'#YPRINT .yk{display:inline-block;border:1px solid #555;width:1.6em;height:3.2em;vertical-align:middle}'
    +'#YPRINT .bl{font-weight:bold}'
    +'@media print{'
    +'@page{size:A4 portrait;margin:12mm}'
    +'html,body{height:auto!important;min-height:0!important;overflow:visible!important;position:static!important;background:#fff!important}'
    +'body>*{display:none!important}'
    +'body>#YPRINT{display:block!important;position:static!important;left:auto!important;margin:0 auto!important}'
    +'}';
  function css(){if(g('YCSS'))return;var s=document.createElement('style');s.id='YCSS';s.appendChild(document.createTextNode(CSS));(document.head||document.documentElement).appendChild(s);}
  function fmt(t){
    var h=esc(t);
    h=h.replace(/(【[0-9０-９]+段落】|【文章[ＡＢAB]】)/g,'<span class="bl">$1</span>');
    return h;
  }
  /* 全ページの下に出す、線とペンの約束 */
  var FT={
    mono:'気持ちの言葉や行動・気持ちが変わった所',
    set:'「しかし」「つまり」のあと・筆者の考え',
    shi:'くり返し・たとえ・心に残る言葉'
  };
  function footer(p){
    return '<div class="yft"><b>設問に線</b>　「何字で」「文末は」「ふさわしくない」など、答え方の指示'
      +'<br><b>本文に線</b>　'+FT[kind(p)]+'（1段落に1本まで）'
      +'<br><b>ペンの色</b>　はじめは黒 → 目標をすぎたら青 →「のびても」で終わり（赤は答え合わせ）</div>';
  }
  var KN=['〇','一','二','三','四','五','六','七','八','九','十'];
  function kan(n){if(n<=10)return KN[n];if(n<20)return '十'+(n%10?KN[n%10]:'');return KN[Math.floor(n/10)]+'十'+(n%10?KN[n%10]:'');}
  function kanNum(s){ /* 「十六字」などを数に */
    var m=/([一二三四五六七八九十]+)字/.exec(s);if(!m)return 0;var t=m[1],n=0,i=t.indexOf('十');
    function v(c){return KN.indexOf(c);}
    if(i<0)return v(t);n=(i===0?1:v(t.charAt(0)))*10;if(i<t.length-1)n+=v(t.charAt(t.length-1));return n;
  }
  function need(q){  /* 答えに使う字数のめやす */
    var s=q.question||'',m=/(\d+)\s*[〜～~]\s*(\d+)\s*字/.exec(s),n=0;
    if(m)n=+m[2];else{m=/(\d+)\s*字/.exec(s);if(m)n=+m[1];else n=kanNum(s);}
    if(!n)n=String(q.answer||'').length;
    return n;
  }
  function qBlock(q,n){
    var s=String(q.question||'').replace(/^【問\s*[0-9０-９]+\s*/,'【');
    s=s.replace(/^【）】/,'').replace(/^【】/,'');
    var h='<div class="yq"><div class="yqt">問'+kan(n)+'</div><div>'+fmt(s)+'</div></div>';
    if(q.fmt==='choice'&&q.choices&&q.choices.length){
      var a=[h];
      for(var i=0;i<q.choices.length;i++)a.push('<div class="yc">'+fmt(q.choices[i])+'</div>');
      a.push('<div class="yc ya">答え <span class="yk"></span></div>');
      return a;
    }
    var per=Math.floor((H-6)/(FS*0.3528*1.05)),cols=Math.max(2,Math.ceil(need(q)/per)+1);
    if(/記述|説明しなさい|書きなさい/.test(q.question||''))cols+=1;
    return [h,'<div class="yab" style="width:'+(cols*9)+'mm"></div>'];
  }
  function sayBlock(p){
    return '<div class="yq"><div class="yqt">おうちの人に説明しよう</div><div>'+esc(SAY[kind(p)])+'</div></div>'
      +'<div class="yab" style="width:27mm"></div><div class="yal" style="margin-left:2mm">メモ</div>';
  }
  function build(p){
    css();
    var old=g('YPRINT');if(old)old.parentNode.removeChild(old);
    var root=document.createElement('div');root.id='YPRINT';document.body.appendChild(root);
    var pages=[],box=null,nb=0;
    var tt=p.t.length>18?p.t.slice(0,18)+'…':p.t,hd='<b>'+esc(tt)+'</b>　'+esc((window.SERNM[p.sr]||p.sr)+' 第'+p.k+'回');
    function newBox(){
      if(nb%2===0){
        var pg=document.createElement('div'),ti=tgt(p),jf='　　時　　分';pg.className='yp'+(nb?'':' first');
        pg.innerHTML='<div class="yh"><span>'+hd+'</span><span class="ypn"></span></div>'
          +(nb?'':'<div class="ytm"><div>はじめ<br>'+jf+'</div>'
            +'<div class="big"><b>目標 '+ti.g+'分</b>'+jf+'<br><small>すぎたら、青ペンで続ける</small></div>'
            +'<div class="big"><b>のびても '+ti.m+'分</b>'+jf+'<br><small>ここで終わり（とちゅうでもやめる）</small></div>'
            +'<div>おわった時刻<br>'+jf+'</div></div>');
        pg.innerHTML+=footer(p);
        root.appendChild(pg);pages.push(pg);
      }
      box=document.createElement('div');box.className='yd';pages[pages.length-1].appendChild(box);nb++;
    }
    function over(){return box.scrollWidth>box.clientWidth+1;}
    function addBlock(html){
      var d=document.createElement('div');d.innerHTML=html;
      var kids=[];while(d.firstChild){kids.push(d.firstChild);box.appendChild(d.firstChild);}
      if(over()&&box.childNodes.length>kids.length){
        for(var i=0;i<kids.length;i++)box.removeChild(kids[i]);
        newBox();for(var j=0;j<kids.length;j++)box.appendChild(kids[j]);
      }
    }
    /* 1つの設問はなるべく同じ段に。1段に入りきらないときだけ、選択肢ごとに分ける */
    function addGroup(a){
      var all=a.join('');
      var d=document.createElement('div');d.innerHTML=all;
      var kids=[];while(d.firstChild){kids.push(d.firstChild);box.appendChild(d.firstChild);}
      if(!over())return;
      for(var i=0;i<kids.length;i++)box.removeChild(kids[i]);
      if(box.childNodes.length){newBox();for(var j=0;j<kids.length;j++)box.appendChild(kids[j]);if(!over())return;for(j=0;j<kids.length;j++)box.removeChild(kids[j]);}
      for(var k=0;k<a.length;k++)addBlock(a[k]);
    }
    function addText(t,first){
      var rest=t;
      while(rest.length){
        var el=document.createElement('div');el.className='ytx';box.appendChild(el);
        el.innerHTML=fmt(rest);
        if(!over())return;
        var lo=0,hi=rest.length;
        while(lo<hi){var mid=Math.ceil((lo+hi)/2);el.innerHTML=fmt(rest.slice(0,mid));if(over())hi=mid-1;else lo=mid;}
        if(lo===0){box.removeChild(el);newBox();continue;}
        el.innerHTML=fmt(rest.slice(0,lo));
        rest=rest.slice(lo).replace(/^\n/,'');
        newBox();
      }
    }
    newBox();
    addBlock('<div class="ytt">'+esc(p.t)+'</div>');
    addText(String(p.qs[0].passage||'').replace(/\r/g,''));
    for(var i=0;i<p.qs.length;i++)addGroup(qBlock(p.qs[i],i+1));
    addBlock(sayBlock(p));
    pages[pages.length-1].className+=' last';
    for(var k=0;k<pages.length;k++){var pn=pages[k].querySelector('.ypn');if(pn)pn.textContent=(k+1)+'/'+pages.length;}
    return pages.length;
  }
  var PT=0;
  function print1(p){
    if(Date.now()-PT>5000){padd(p.id,1);card();}   /* 続けて2度押しても1回 */
    PT=Date.now();
    build(p);
    setTimeout(function(){try{window.print();}catch(e){alert('印刷できませんでした。ブラウザのメニューから「印刷」をえらんでください。');}},300);
  }

  /* ---------- 表示のタイミング ---------- */
  if(typeof window.shP==='function'){
    var shP0=window.shP;
    window.shP=function(n){var r=shP0.apply(this,arguments);if(n===0)try{card();}catch(e){}return r;};
  }
  if(typeof window.setProf==='function'){
    var sp0=window.setProf;
    window.setProf=function(){var r=sp0.apply(this,arguments);try{card();}catch(e){}return r;};
  }
  var tries=0,tk=setInterval(function(){tries++;if((window.AQ&&window.AQ.length)||tries>120){clearInterval(tk);try{card();}catch(e){}}},500);
  window.YOMI={ver:VER,lines:LINES,asks:asks,list:list,build:build,start:start,card:card};
})();
