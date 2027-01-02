/* ===== 英検4級「文の形」の解説（eiken_grammar.js） =====
   eiken.html の本体の script のあと、study_logger.js の前に1行で読み込む。ES5。
   ・5問コース（ミックス）で「今日の形」を1つ決め、解説1枚 →（その形3問＋ほか2問＋復習）の順に出す
   ・進み方：その形の直近5問中4問正解、または12問やったら次の形へ（できていない問題は今までどおり復習に出る）
   ・保存：ek_gr_{学習者} = {v:1, i:今の形の番号, r:[直近の○×], n:この形で解いた数, lap:何周目, seen:{問題id:日付}, d:解説を見た日}
   ・並べ替えの答え合わせで、文を「だれが・する・何を…」の色つきの箱に分けて見せる（PARTS）
   ・文法の用語は 主語・動詞・過去・未来・疑問文 まで。ほかはやさしい言葉で書く */
(function(){
  'use strict';
  var C={S:['だれが・何が','#dbeafe','#1e40af'],V:['する','#fee2e2','#991b1b'],B:['です・いる','#fee2e2','#991b1b'],H:['助けることば','#fce7f3','#9d174d'],
    O:['何を','#dcfce7','#166534'],N:['だれに','#d1fae5','#065f46'],C:['どんな・何','#fef9c3','#854d0e'],P:['どこ','#ede9fe','#5b21b6'],T:['いつ','#e0f2fe','#075985'],
    Q:['たずねることば','#ffedd5','#9a3412'],W:['つなぐことば','#e5e7eb','#374151'],X:['くわしく','#f1f5f9','#334155']};
  /* t 題 / s 説明 / o 語順の箱（PARTS と同じ書き方） / e 例文[英,日] / x よくあるまちがい[×,○,わけ] / q この形の問題（基本→標準） */
  var F=[
  {t:'「〜です」の文',s:'「AはBです」は、A のすぐあとに am / is / are を置くよ。日本語の「です」は最後だけど、英語では2番目！',o:'S:My house|B:is|C:big',
   e:[['I am thirsty.','わたしはのどがかわいています。'],['This bag is heavy.','このかばんは重いです。']],x:['This bag heavy.','This bag is heavy.','is をわすれないでね。「〜ではない」は is のあとに not。'],
   q:'r050 r072 v016 v024 v038 v039 v041 r040 r085 r088'},
  {t:'「する」の文のならべ方',s:'英語は「だれが → する → 何を → どこで → いつ」の順。日本語とちがって、「する」が2番目に来るよ。',o:'S:I|V:play|O:soccer|P:in the park|T:every day',
   e:[['We walk our dog every morning.','わたしたちは毎朝、犬の散歩をします。'],['My father drinks coffee before work.','父は仕事の前にコーヒーを飲みます。']],x:['I soccer play.','I play soccer.','「する」が先、「何を」があと。he や she のときは plays のように s がつくよ。'],
   q:'r024 r026 r047 r056 v011 v074 v084 v096 r029 r086 r093'},
  {t:'たずねる文',s:'What や Where などの「たずねることば」をいちばん前に置いて、そのあとに do / does / is が来るよ。',o:'Q:What time|H:do|S:you|V:get up',
   e:[['Where do you live?','あなたはどこに住んでいますか。'],['How many brothers do you have?','兄弟は何人いますか。']],x:['What time you get up?','What time do you get up?','do をわすれないでね。How many（いくつ）のあとには、物の名前が来るよ。'],
   q:'r002 r080 r090 r096 v022 v040 v059 v060 v100 r015 r033 r049 r068 r069 r074 r095'},
  {t:'「〜しているところ」の文',s:'今やっているさいちゅうのことは「am / is / are ＋ 〜ing」。2つでセットだよ。',o:'S:My mother|B:is|V:cooking|P:in the kitchen|T:now',
   e:[['He is reading a book.','彼は本を読んでいるところです。'],['He was reading a book.','彼は本を読んでいるところでした。']],x:['My mother cooking now.','My mother is cooking now.','is と ing は、いつもいっしょ。was / were なら「〜していた」になるよ。'],
   q:'r003 r032 r075 r076 v021 v079 r017 r059'},
  {t:'過去の文（〜した）',s:'yesterday（きのう）や last（この前の）があったら過去の文。「する」を過去の形に変えるよ（go → went、play → played）。',o:'S:I|V:went|P:to the park|T:yesterday',
   e:[['I got up at six.','わたしは6時に起きました。'],['Where did you go?','あなたはどこへ行きましたか。']],x:['Where did you went?','Where did you go?','did があるときは、「する」はもとの形にもどるよ。am / is の過去は was、are の過去は were。'],
   q:'r006 r031 r052 r099 r071 r083 r064 r046 r094 v001 v012 v018 v032 v033 v061 v077 v086 r012 r023 r041 r045 r053 r065 r067 r084'},
  {t:'「〜できる」「〜しなければならない」',s:'can（できる）、must / have to（しなければならない）は、「する」のすぐ前に置くよ。',o:'S:My brother|H:can|V:speak|O:English|X:very well',
   e:[['I can swim.','わたしは泳げます。'],['You must not run here.','ここで走ってはいけません。']],x:['He can speaks English.','He can speak English.','can や must のあとの「する」は、いつももとの形。s や ing はつけないよ。'],
   q:'r018 r021 r038 r078 v020 v051 v055 r055 r098'},
  {t:'おねがい・さそう文',s:'Can you 〜?（〜してくれる？）、Can I / May I 〜?（〜してもいい？）、Let\'s 〜.（〜しよう）。you か I かで意味が変わるよ。',o:'H:Can|S:you|V:open|O:the window',
   e:[['Can you help me?','手伝ってくれますか。'],['Can I use your pen?','ペンを使ってもいいですか。']],x:['Can I open the window for me?','Can you open the window for me?','相手にしてもらうときは you、自分がするときは I。「〜しなさい」は、「する」から始めるよ。'],
   q:'r005 r043 r091 r013 r036 r057 r060 r092 r020 v003 v017 v027 v031 v034 v056 v065 v066 v091 v092 v097 r014 r028 r048 r051 r070 r100'},
  {t:'未来の文（これからのこと）',s:'これからのことは will か、am / is / are going to を使うよ。どちらも、あとの「する」はもとの形。',o:'S:We|H:are going to|V:visit|O:Kyoto|T:next week',
   e:[['I will call you later.','あとで電話するね。'],['I am going to visit my grandparents.','祖父母をたずねる予定です。']],x:['I going to visit Kyoto.','I am going to visit Kyoto.','going to の前の am / is / are をわすれないでね。will は1語だけでいいよ。'],
   q:'v014 v029 v054 v098 v078 r007 r016 r025 r037 r089'},
  {t:'「〜すること」「〜するために」',s:'「する」を2つ使いたいときは、2つめを「to ＋ もとの形」か「〜ing」に変えるよ。「〜するために」は to だけ。',o:'S:I|V:like|O:to play soccer|T:after school',
   e:[['I want to be a teacher.','わたしは先生になりたいです。'],['I went to the library to study.','わたしは勉強するために図書館へ行きました。']],x:['I like play soccer.','I like to play soccer.','want のあとは to だけ。at や for のあとは ing だよ（good at playing）。'],
   q:'r001 r010 r027 r022 r042 v042 v043 r009 r030 r035 r061 r062 r066 r077'},
  {t:'くらべる文',s:'2つをくらべるときは「〜er than …」（…より〜）、3つ以上の1番は「the 〜est」。長いことばは more / the most を使うよ。',o:'S:Ken|B:is|C:taller|X:than Tom',
   e:[['This bag is heavier than that one.','このかばんはあのかばんより重いです。'],['Ken is the tallest in his class.','ケンはクラスでいちばん背が高いです。']],x:['Ken is taller Tom.','Ken is taller than Tom.','「〜より」の than をわすれないでね。1番のときは the をつけるよ。'],
   q:'r034 r039 r063 v006 v047 v048 r004 r011 r081 r082'},
  {t:'「〜があります」の文',s:'「…に〜がある・いる」は There is 〜（1つ）、There are 〜（2つ以上）。場所は最後に置くよ。',o:'H:There|B:is|S:a big park|P:near my house',
   e:[['There is a cat under the table.','テーブルの下にねこがいます。'],['There are many students in the gym.','体育館に生徒がたくさんいます。']],x:['There is two cats here.','There are two cats here.','2つ以上なら are。過去のことなら was / were になるよ。'],
   q:'r008 r054 v013 v052 v090 r044'},
  {t:'文と文をつなぐことば',s:'because（〜なので）、if（もし〜なら）、after（〜したあとで）、before（〜する前に）は、2つの文をつなぐよ。つないだあとも「だれが → する」の順。',o:'S:She|V:stayed|P:home|W:because|S:she|V:had|O:a cold',
   e:[['I watched TV after I finished my homework.','宿題を終えたあと、テレビを見ました。'],['Let\'s go out if it is sunny.','もし晴れたら出かけよう。']],x:['Because I stayed home, I was sick.','I stayed home because I was sick.','because のすぐあとに、わけが来るよ。×の文だと「家にいたから病気だった」という意味になってしまうよ。'],
   q:'r087 r019 r058 r073 r079 r097'}
  ];
  /* 並べ替え100文の区切り（ek4-reo-001 から順番） */
  var PARTS=[
  'S:I|V:like|O:to play soccer|T:after school','Q:What time|H:do|S:you|V:get up','S:My father|B:is|V:cooking|P:in the kitchen|T:now','S:This book|B:is|C:more interesting|X:than that one','H:Can|S:you|V:open|O:the window|X:for me',
  'S:I|V:met|O:my friend|P:in the park|T:yesterday','S:It|H:will|B:be|C:rainy|P:in Osaka|T:tomorrow','H:There|B:is|S:a big park|P:near my house','V:Thank|N:you|X:for helping me|X:with my homework','S:I|V:want|O:to be a teacher|T:in the future',
  'S:Ken|V:runs|X:the fastest|P:in his class','S:My mother|V:bought|N:me|O:a new bag','V:Wash|O:your hands|W:before|S:you|V:eat|O:dinner','H:Can|S:you|V:tell|N:me|O:the way to the station','Q:What sport|H:do|S:you|V:like|X:the best',
  'S:We|H:are going to|V:go|P:to the sea|T:next week','S:I|B:was|V:taking|O:a bath|T:at that time','S:My brother|H:can|V:speak|O:English|X:very well','S:We|V:stayed|P:home|W:because|S:it|B:was|V:raining|X:hard',"H:Let's|V:take|O:some pictures|P:in the park",
  'S:You|H:must|B:be|C:quiet|P:in the library','S:I|V:like|O:reading books about animals','Q:Where|H:did|S:you|V:go|X:with your family|T:yesterday','S:My sister|V:has|O:a big white dog','Q:How long|H:will|S:you|V:stay|P:in Japan',
  'S:We|V:walk|O:our dog|T:every morning','S:I|V:want|O:to eat sandwiches|X:for lunch','H:Can|S:I|V:use|O:your pen|T:for a minute','S:My grandfather|V:walks|T:for about two hours|T:every day','S:She|V:stopped|O:playing the piano|W:and|V:went|P:to bed',
  'S:I|V:got up|T:at six|T:this morning','S:My mother|B:is|V:making|O:dinner|P:in the kitchen','Q:What|H:does|S:your father|V:do|X:for work','S:This bag|B:is|C:heavier|X:than that one','S:I|V:went|P:to the library|X:to study English',
  'H:May|S:I|V:use|O:your dictionary|T:for a minute','S:We|H:are going to|V:visit|O:our grandparents|T:next week','S:You|H:must not|V:run|P:in the hallway','S:Ken|B:is|C:the tallest|P:in his class','S:This question|B:is|C:too difficult|X:for me',
  'Q:What time|H:did|S:you|V:go|P:to bed|T:last night','S:My brother|B:is|C:good|X:at playing soccer','H:Can|S:you|V:help|N:me|X:with my homework','H:There|B:were|S:a lot of children|P:in the park','S:I|V:went|P:to Hokkaido|T:during summer vacation',
  'Q:Who|V:made|O:this cake|X:for the party','S:My father|V:drinks|O:coffee|T:every morning|T:before work','H:Will|S:you|V:close|O:the door|X:for me','Q:Which season|H:do|S:you|V:like|X:the best','S:My house|B:is not|C:far|P:from the station',
  'H:Would|S:you|V:like|O:something to drink','S:I|V:finished|O:my homework|T:yesterday evening','S:My uncle|V:showed|N:me|O:some pictures of his trip','H:There|B:is|S:a famous temple|P:in this town','S:We|H:have to|V:help|O:each other',
  'S:I|V:take care of|O:my dog|T:every day','H:Can|S:I|V:take|O:pictures|P:in this room',"H:Let's|V:go|X:on a picnic|W:if|S:it|B:'s|C:sunny|T:tomorrow",'S:I|B:was|V:talking|X:with my friend|X:on the phone|T:at that time','H:May|S:I|V:sit|P:on this chair',
  'S:My dream|B:is|C:to travel around the world','H:Do|S:you|V:have|O:anything to eat','S:She|H:can|V:swim|X:faster|X:than her brother','Q:Why|B:were|S:you|C:late|X:for school|T:this morning','S:I|V:ate|O:two pieces of pizza|X:for lunch',
  'S:My sister|V:likes|O:taking care of animals','S:The train|V:arrived|P:at the station|T:on time','Q:What color|B:is|S:your new umbrella','Q:What time|H:do|S:you|X:usually|V:get up|T:on Sundays','H:Can|S:you|V:speak|X:a little more slowly',
  'S:We|V:had|O:a good time|P:at the beach','S:The shop|B:is|C:open|T:from ten to six','S:I|V:watched|O:TV|W:after|S:I|V:finished|O:my homework','Q:How many students|B:are|H:there|P:in your school','S:My brother|B:is|V:studying|O:history|P:at college',
  'S:He|B:was|V:reading|O:a book|P:in his room','X:Please|V:tell|N:me|O:how to use this computer','S:I|H:have to|V:do|O:my homework|T:before dinner','S:School|B:was|C:closed|W:because|S:it|V:snowed|X:a lot','Q:Who|B:is|S:that tall boy|P:over there',
  "S:It|B:'s|C:warmer|T:today|X:than it was yesterday",'S:I|V:came|P:to school|X:the earliest|P:in my class','Q:Where|H:did|S:you|V:buy|O:that cap','S:My father|V:made|O:breakfast|X:for all of us','S:Ken and I|B:are|P:in the same class',
  'S:My grandfather|V:takes|O:a walk|P:in the park|T:every morning','S:She|V:stayed|P:home|W:because|S:she|V:had|O:a cold','S:This song|B:is|C:popular|X:among young people in Japan','S:We|B:are|V:moving|P:to a new house|T:next month','Q:What time|H:does|S:the movie|V:start|T:tonight',
  'H:Can|S:you|V:say|O:it|X:one more time','H:Can|S:I|V:have|O:a glass of cold water','P:In Japan,|S:the school year|V:starts|T:in April','S:My sister|V:went shopping|X:with our mother','Q:What|B:is|S:your favorite kind of food',
  'Q:How|H:can|S:I|V:get|P:to the restaurant',"H:Let's|V:stay|P:inside|W:because|S:it|B:'s|C:cold|T:today","S:I|H:can't|V:remember|O:the name of that song",'S:I|V:heard|O:a strange sound|P:under the bed','H:Shall|S:I|V:carry|O:your bag|X:for you'
  ];
  function id(c){return 'ek4-'+(c.charAt(0)==='r'?'reo-':'voc-')+c.slice(1);}
  var FO={};F.forEach(function(f,i){f.ids=f.q.split(' ').map(id);f.ids.forEach(function(x){FO[x]=i;});});

  function css(){
    if(ge('EKGC'))return;var s=document.createElement('style');s.id='EKGC';
    s.appendChild(document.createTextNode('.gbx{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}.gbx>span{border-radius:8px;padding:4px 9px 6px;font-size:17px;font-weight:700;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;line-height:1.35}.gbx small{display:block;font-size:10px;font-weight:600;opacity:.85}'
      +'.gls{font-size:15px;line-height:1.8}.gls h2{font-size:19px;margin-bottom:6px;color:var(--pu)}.gls .ex{border-top:1px solid var(--b1);padding:8px 0}.gls .ex .en{font-size:18px}.gls .ng2{background:var(--rdbg);border-radius:8px;padding:8px 12px;margin-top:8px}.gls s{color:var(--rd)}'
      +'.glk{border:1.5px solid var(--pu);background:var(--card);color:var(--pu);border-radius:8px;padding:10px 12px;font-size:14px;font-weight:700;font-family:inherit;cursor:pointer;width:100%;margin-top:10px;min-height:44px}'));
    document.head.appendChild(s);
  }
  function boxes(p){
    css();return '<div class="gbx">'+p.split('|').map(function(x){var k=C[x.charAt(0)];return '<span style="background:'+k[1]+';color:'+k[2]+'"><small>'+k[0]+'</small>'+escH(x.slice(2))+'</span>';}).join('')+'</div>';
  }
  function parts(q){var m=/^ek4-reo-(\d+)$/.exec(q.id);return m?PARTS[+m[1]-1]||'':'';}
  function html(i){
    css();var f=F[i],h='<div class="gls"><h2>&#128214; '+f.t+'</h2><div>'+f.s+'</div>'+boxes(f.o);
    f.e.forEach(function(x){h+='<div class="ex"><div class="en">'+escH(x[0])+'</div><div style="font-size:13px;color:var(--mt)">'+x[1]+'</div>'+ttsBtn(x[0],'聞く')+'</div>';});
    return h+'<div class="ng2">よくあるまちがい<br><s>&#10060; '+escH(f.x[0])+'</s><br><b>&#11093; '+escH(f.x[1])+'</b><div style="font-size:13px">'+f.x[2]+'</div></div></div>';
  }

  /* ---------- 進みぐあい ---------- */
  var G=null,GP=0,IDS={};
  function fresh(o){o=(o&&typeof o==='object'&&o.v===1)?o:{};return {v:1,i:(o.i>=0&&o.i<F.length)?o.i:0,r:(o.r instanceof Array)?o.r.slice(-5):[],n:o.n||0,lap:o.lap||1,seen:o.seen||{},d:o.d||''};}
  function load(){if(!G||GP!==PROF){G=fresh(lsGet(K('gr'),null));GP=PROF;}return G;}
  function save(){lsSet(K('gr'),G);}
  function on(){return CNT==='5'&&MODE==='mix'&&String(GRADE)==='4';}
  /* 今日の形から3問・ほか2問（習った形と、単語・会話。まだ習っていない形の並べ替えは出さない） */
  function pick5(rest,rv,all){
    load();IDS={};var f=F[G.i],by={},a,i,out=[],used={};
    rest.forEach(function(q){by[q.id]=q;});
    a=f.ids.map(function(x){return by[x];}).filter(Boolean);
    var inRv={};rv.forEach(function(q){inRv[q.id]=1;});
    a=shArr(a).sort(function(x,y){   /* まだ解いていない→前に解いた日が古い順。1周目は基本を先に */
      var sx=G.seen[x.id]||'',sy=G.seen[y.id]||'';if(sx!==sy)return sx<sy?-1:1;
      var dx=isStd(x)?1:0,dy=isStd(y)?1:0;return dx-dy;});
    /* 同じ日に同じ問題を2度出さない（その分はほかの問題でうめる） */
    a=a.filter(function(q){return G.seen[q.id]!==todayStr();});
    /* ×がたまっていて3問に足りない形は、その形の×の問題でうめる（進まなくなるのを防ぐ） */
    if(a.length<3)a=a.concat(shArr(all.filter(function(q){return FO[q.id]===G.i&&!by[q.id]&&!inRv[q.id]&&G.seen[q.id]!==todayStr();})).slice(0,3-a.length));
    /* 3問のうち2問は並べ替え（文を組み立てる練習）。足りなければもう一方でうめる */
    var ro=a.filter(function(q){return q.cat==='reorder';}),vo=a.filter(function(q){return q.cat!=='reorder';});
    a=ro.slice(0,2).concat(vo.slice(0,1),ro.slice(2),vo.slice(1)).slice(0,3);
    a.forEach(function(q){out.push(q);used[q.id]=1;IDS[q.id]=1;});
    rv.forEach(function(q){if(FO[q.id]===G.i&&G.seen[q.id]!==todayStr())IDS[q.id]=1;});   /* 復習で出た今日の形も数える */
    var o=rest.filter(function(q){if(used[q.id])return false;if(!LV.up&&isStd(q))return false;var n=FO[q.id];return n===undefined?q.cat!=='reorder':(n!==G.i&&(G.lap>1||n<G.i));});
    var dl=shArr(o.filter(function(q){return q.cat==='dialogue';})),ot=shArr(o.filter(function(q){return q.cat!=='dialogue';}));
    while(out.length<5&&(dl.length||ot.length)){if(dl.length)out.push(dl.shift());if(out.length<5&&ot.length)out.push(ot.shift());}
    return out;
  }
  /* 1回目の答えだけ数える。次の形へ進んだら、知らせる文を返す */
  function judged(q,ok){
    if(!IDS[q.id])return '';delete IDS[q.id];load();
    G.seen[q.id]=todayStr();G.r.push(ok?1:0);G.r=G.r.slice(-5);G.n++;
    var s=0;G.r.forEach(function(x){s+=x;});var nx='',ps=G.r.length>=5&&s>=4;
    if(ps||G.n>=12||(G.n>=5&&G.n>=F[G.i].ids.length)){
      G.i++;if(G.i>=F.length){G.i=0;G.lap++;}G.r=[];G.n=0;G.d='';nx=(ps?'🎉 この形は合格！':'この形はひとまずここまで。まちがえた問題は復習で出ます。')+'次は「'+F[G.i].t.replace(/[「」]/g,'')+'」。';IDS={};
    }
    save();return nx;
  }
  /* 始める前の1枚。今日もう見ていれば、すぐ始める（ホームの「説明を読む」からはいつでも見られる） */
  function intro(go){
    load();if(G.d===todayStr()){go();return;}
    page(G.i,'この形で解いてみよう ▶',function(){load().d=todayStr();save();go();});
  }
  function page(i,btn,go){
    stopSpeak();shP(1);ge('PP').textContent='今日の形';ge('PD').innerHTML='';ge('QM').innerHTML='<span class="tg" style="background:var(--pubg);color:var(--pu)">文の形 '+(i+1)+' / '+F.length+'</span>';
    ge('QB').innerHTML=html(i);ge('RA').innerHTML='<button class="stbtn" id="EKGO" type="button" style="margin-top:14px;background:var(--pu)">'+btn+'</button>';
    ge('EKGO').addEventListener('click',go);try{ge('MAIN').scrollTop=0;}catch(e){}
  }
  /* 解説の中の「説明をもう一度」：その場で開く */
  function again(q){
    var i=FO[q.id];if(i===undefined)return '';css();
    return '<button class="glk" type="button" data-ekg="'+i+'">&#128214; '+F[i].t+' の説明を見る</button>';
  }
  document.addEventListener('click',function(e){
    var t=e.target;while(t&&t!==document){if(t.getAttribute&&t.getAttribute('data-ekg')!==null){var d=document.createElement('div');d.className='card';d.style.cssText='margin-top:10px;color:var(--tx)';d.innerHTML=html(+t.getAttribute('data-ekg'));t.parentNode.replaceChild(d,t);return;}t=t.parentNode;}
  });
  function home(){
    load();if(!on())return '';css();
    return '今日の形：<b>'+F[G.i].t+'</b>（'+(G.i+1)+'/'+F.length+(G.lap>1?'・'+G.lap+'周目':'')+'）<button class="glk" type="button" id="EKGH" style="margin:0 0 0 8px;width:auto;padding:6px 12px;min-height:40px;font-size:13px">&#128214; 説明を読む</button>';
  }
  window.EKG={F:F,C:C,PARTS:PARTS,of:FO,on:on,pick:pick5,judged:judged,intro:intro,page:page,again:again,boxes:boxes,parts:parts,home:home,
    data:function(){return load();},set:function(o){G=fresh(o);GP=PROF;save();},reload:function(){G=null;},now:function(){return load().i;}};
})();
