/* ===== 長文を紙で読む（yomi.js） =====
   index.html で、miwake.js のあと・study_sync.js の前に1行で読み込む。questions.json と本体のコードは変えない。
   ・ホームのカードで長文をえらび、「印刷する」で本文と設問を縦書き・A4たて（2段）で印刷する
   ・「答えを入れる」で、その長文の設問だけを順番に出す。紙で解くので、この間はアプリの時間の判定をしない（紙に始めと終わりの時刻を書く）
   ・最後の設問のあと、結果の前に「30秒で説明してみて」を出し、◎△を記録する
   ・保存キー：jym3_{学習者} = {v:1, d:{passage_id:[日付, 正解数, 問数, '◎'|'△'|'']}}（同期にも自動で入る）
   ・学習ログ：問題の配列に付けた _yomi（題名・◎△）を study_logger.js が読み、メールに「長文「題名」…・説明△」と出る */
(function(){
  'use strict';
  function g(i){return document.getElementById(i);}
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function key(){return 'jym3_'+(window.PROF===2?2:1);}
  function load(){var d=null;try{d=JSON.parse(localStorage.getItem(key())||'null');}catch(e){}return d&&d.v===1&&d.d?d:{v:1,d:{}};}
  function save(d){try{localStorage.setItem(key(),JSON.stringify(d));}catch(e){}}
  /* 文の種類ごとの問いかけ */
  function prompt_(q){
    var t=(q.passage_theme||'')+(q.unit||'');
    if(/説明文|論説文/.test(t))return '筆者がいちばん言いたいことは何だった？';
    if(/物語|小説/.test(t))return 'だれが、どんなことがあって、どう変わったお話だった？';
    if(/詩/.test(t))return 'どんなようすや気持ちを書いた詩だった？';
    return 'つまり、どんなお話だった？';
  }
  function list(){   // 長文の一覧（新しい回から）
    var by={},out=[];
    (window.AQ||[]).forEach(function(q){if(!q.passage_id||!q.passage)return;if(!by[q.passage_id]){by[q.passage_id]=[];out.push(by[q.passage_id]);}by[q.passage_id].push(q);});
    out.forEach(function(a){a.sort(function(x,y){return (x.qno||0)-(y.qno||0);});});
    return out.sort(function(a,b){return (b[0].kai-a[0].kai)||(a[0].diff==='標準'?-1:1);});
  }
  function title(q){return (q.passage_title||'長文').replace(/（(オリジナルの物語|詩)）$/,'');}
  function find(id){return list().filter(function(a){return a[0].passage_id===id;})[0];}

  /* ---------- 印刷 ---------- */
  /* 1ページ＝2段。端末の印刷の余白が大きくても入るように、A4より小さめに作る */
  var W=172,H=116;   // 1段の大きさ（mm）
  function css(){
    if(g('YCSS'))return;var s=document.createElement('style');s.id='YCSS';
    s.textContent='#YPRINT{display:none}'
      +'#YPRINT.mz{display:block;position:absolute;left:0;top:0;visibility:hidden;z-index:-1}'
      +'#YPRINT .yp{width:'+W+'mm;height:245mm;overflow:hidden;margin:0 auto;color:#000;background:#fff;page-break-inside:avoid;break-inside:avoid}'
      +'#YPRINT .yp+.yp{page-break-before:always;break-before:page}'
      +'#YPRINT .yh{font:11px/1.5 sans-serif;display:flex;justify-content:space-between;height:6mm;border-bottom:.3mm solid #000}'
      +'#YPRINT .yt{width:'+W+'mm;height:'+H+'mm;margin-top:3mm;writing-mode:vertical-rl;-webkit-writing-mode:vertical-rl;text-orientation:mixed;font-family:"Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP","Noto Serif JP",serif;font-size:4mm;line-height:7.2mm;overflow:hidden}'
      +'#YPRINT .yt p{margin:0;min-width:7.2mm}'
      +'#YPRINT .yq{font-weight:700}#YPRINT .gp{margin-right:4mm!important}#YPRINT .yc{padding-top:4mm;text-indent:0}'
      +'#YPRINT .tt{font-size:5.2mm;font-weight:700}'
      +'#YPRINT .tc{-webkit-text-combine:horizontal;text-combine-upright:all}#YPRINT .up{text-orientation:upright;-webkit-text-orientation:upright}'
      +'#YPRINT .bx{width:30mm;height:'+(H-2)+'mm;border:.3mm solid #888;box-sizing:border-box;margin:0 2mm;font-size:3.2mm;line-height:5mm;color:#666;padding:1mm}'
      +'#YPRINT .or{border:.5mm solid #000;padding:2mm 1.5mm;margin:0 3mm;height:'+(H-6)+'mm;box-sizing:border-box}'
      +'@page{size:A4 portrait;margin:14mm 12mm}'
      +'@media print{html.ypr body>*:not(#YPRINT){display:none!important}html.ypr #YPRINT{display:block!important}html.ypr,html.ypr body{height:auto!important;max-height:none!important;min-height:0!important;overflow:visible!important;background:#fff!important;margin:0!important;padding:0!important;position:static!important;display:block!important}}';
    document.head.appendChild(s);
  }
  /* 文を、1文字ずつ（数字は2〜3けたをひとまとめ）に分ける */
  function atoms(t){
    return (String(t).match(/[0-9]{1,3}(?![0-9])|[A-Za-z]|[\s\S]/g)||[]).map(function(c){
      if(/^[0-9]{2,3}$/.test(c))return '<span class="tc">'+c+'</span>';
      if(/^[0-9A-Za-z]$/.test(c))return '<span class="up">'+c+'</span>';
      return esc(c);});
  }
  function blocks(qs){   // [クラス, 文] または [クラス, null, html]
    var q=qs[0],B=[['tt',title(q)]],poem=/詩/.test((q.passage_title||'')+(q.unit||''));
    var p=q.passage.replace(/\r/g,'');if(!poem)p=p.replace(/\n{2,}/g,'\n');
    p.split('\n').forEach(function(l){B.push(['',l]);});
    B.push(['NEW','']);
    qs.forEach(function(x){
      x.question.split('\n').forEach(function(l,i){if(l.trim())B.push([i?'yc':'yq gp',l]);});
      if(x.fmt==='choice')(x.choices||[]).forEach(function(c,i){B.push(['yc',LBS[i]+'．'+trC(c)]);});
      else if(!x.nuki&&/[0-9０-９]+字.*(説明|書き|答え)/.test(x.question))B.push(['bx',null,'下書き']);
    });
    B.push(['or',null,'<b>まとめタイム（おうちの人に30秒で話そう）</b><br>'+esc(prompt_(q))]);
    return B;
  }
  function build(qs){
    css();var old=g('YPRINT');if(old)old.parentNode.removeChild(old);
    var root=document.createElement('div');root.id='YPRINT';root.className='mz';document.body.appendChild(root);
    var q=qs[0],page=null,tier=null,n=0,lim=0;
    function newTier(){
      if(n%2===0){page=document.createElement('div');page.className='yp';root.appendChild(page);
        page.innerHTML='<div class="yh"><span>国語 '+esc((window.SERNM&&SERNM[q.series]?SERNM[q.series]+' ':'')+'第'+q.kai+'回 '+title(q))+'</span><span>'+(n?'':'目安15分　はじめ　　：　　　おわり　　：　　　')+(n/2+1)+'ページ</span></div>';}
      tier=document.createElement('div');tier.className='yt';page.appendChild(tier);n++;lim=tier.getBoundingClientRect().width*0.99;
    }
    function fits(){   // 縦書きは右から左へのびる。最後のかたまりの左はしが、段の中にあるか
      var b=tier.getBoundingClientRect(),l=tier.lastChild;if(!l)return true;
      return b.right-l.getBoundingClientRect().left<=lim;
    }
    newTier();
    blocks(qs).forEach(function(b){
      var el;
      if(b[0]==='NEW'){el=document.createElement('div');el.style.cssText='width:0;height:'+H+'mm;border-left:.4mm solid #000;margin:0 4mm';tier.appendChild(el);if(!fits()){tier.removeChild(el);newTier();}return;}
      if(b[1]===null){el=document.createElement('div');el.className=b[0];el.innerHTML=b[2];tier.appendChild(el);if(!fits()){tier.removeChild(el);newTier();tier.appendChild(el);}return;}
      var a=atoms(b[1]),first=true;
      if(!a.length)a=['　'];
      while(a.length){
        el=document.createElement('p');el.className=b[0]+(first?'':' ct');if(!first)el.style.marginRight='0';el.innerHTML=a.join('');tier.appendChild(el);
        if(fits())break;
        var lo=0,hi=a.length;   // 入る文字数をさがす
        while(lo<hi){var m=(lo+hi+1)>>1;el.innerHTML=a.slice(0,m).join('');if(fits())lo=m;else hi=m-1;}
        while(lo>0&&lo<a.length&&/^[、。」』）？！…ー]$/.test(a[lo]))lo--;   // 段の頭に句読点を置かない
        if(lo<1){tier.removeChild(el);if(!tier.firstChild)break;newTier();continue;}
        el.innerHTML=a.slice(0,lo).join('');a=a.slice(lo);first=false;newTier();
      }
    });
    root.className='';
    return root;
  }
  function doPrint(id){
    var qs=find(id);if(!qs)return;
    build(qs);document.documentElement.classList.add('ypr');
    window.print();
  }

  /* ---------- 答えを入れる ---------- */
  function start(id){
    var qs=find(id);if(!qs)return;qs=qs.slice();
    qs._yomi={id:id,t:title(qs[0]),say:''};
    window.SE={qs:qs,idx:0,res:[],done:false,sel:null,subs:null};
    shP(1);rnQ();
  }
  function cur(){var S=window.SE;return S&&S.qs&&S.qs._yomi;}
  var tm=window.tmMode;if(typeof tm==='function')window.tmMode=function(){return cur()?'off':tm.apply(this,arguments);};
  /* 結果の前に「まとめタイム」 */
  function ask(y,done){
    var o=document.createElement('div');o.id='YASK';o.style.cssText='position:fixed;left:0;top:0;right:0;bottom:0;z-index:9000;background:rgba(30,35,50,.55);display:flex;align-items:center;justify-content:center;padding:18px';
    var B='flex:1;border:none;border-radius:12px;padding:16px 8px;font-size:17px;font-weight:800;font-family:inherit;cursor:pointer;color:#fff;';
    o.innerHTML='<div style="background:#fff;color:#222;border-radius:18px;max-width:520px;width:100%;padding:22px;text-align:center"><div style="font-size:15px;font-weight:700;color:#7a5b00">&#128172; まとめタイム</div>'
      +'<div style="font-size:21px;font-weight:800;line-height:1.6;margin:10px 0">'+esc(prompt_(SE.qs[0]))+'</div><div style="font-size:15px;line-height:1.6;margin-bottom:16px">本文を見ないで、おうちの人に30秒で話してみよう</div>'
      +'<div style="display:flex;gap:10px"><button type="button" data-v="◎" style="'+B+'background:#1e7a3c">◎ 言えた</button><button type="button" data-v="△" style="'+B+'background:#c77700">△ あやしい</button></div>'
      +'<button type="button" data-v="" style="border:none;background:none;color:#777;font-size:13px;margin-top:14px;font-family:inherit;padding:8px">今日はとばす</button></div>';
    document.body.appendChild(o);
    [].forEach.call(o.querySelectorAll('button'),function(b){b.onclick=function(){o.parentNode.removeChild(o);y.say=b.getAttribute('data-v');done();};});
  }
  var sr=window.shR;
  if(typeof sr==='function')window.shR=function(){
    var y=cur(),self=this,ar=arguments;
    if(!y||y.done||g('YASK'))return sr.apply(this,arguments);
    if(window.stpT)stpT();
    ask(y,function(){
      y.done=true;
      try{var S=window.SE,d=load(),t=new Date();d.d[y.id]=[t.getFullYear()+'-'+('0'+(t.getMonth()+1)).slice(-2)+'-'+('0'+t.getDate()).slice(-2),S.res.filter(Boolean).length,S.qs.length,y.say];save(d);}catch(e){}
      sr.apply(self,ar);
    });
  };

  /* ---------- ホームのカード ---------- */
  function card(){
    var ref=g('MWCARD')||g('SRCARD');if(!ref||!window.AQ||!AQ.length)return;
    var L=list();if(!L.length)return;var c=g('YCARD'),d=load().d;
    if(!c){c=document.createElement('div');c.id='YCARD';c.style.cssText='background:#fff;border:2px solid #b0507f;border-radius:12px;padding:12px 14px;margin:0 0 14px';ref.parentNode.insertBefore(c,ref.nextSibling);}
    var old=g('YSEL')&&c.getAttribute('data-p')===key()?g('YSEL').value:'',pick='';
    if(old&&!d[old])pick=old;
    if(!pick){var u=L.filter(function(a){return !d[a[0].passage_id];}),s=u.filter(function(a){return a[0].diff==='標準';});pick=((s[0]||u[0]||L[0])[0]).passage_id;}
    c.setAttribute('data-p',key());
    var B='border:none;border-radius:10px;color:#fff;font-size:15px;font-weight:800;padding:11px 14px;font-family:inherit;cursor:pointer;';
    c.innerHTML='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:15px">&#128214; 長文を紙で読む</b><span style="font-size:12px;color:var(--mt)">印刷して解く → 答えだけ入れる</span></div>'
      +'<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><select id="YSEL" style="flex:1 1 220px;min-width:0">'+L.map(function(a){var q=a[0],r=d[q.passage_id];
        return '<option value="'+esc(q.passage_id)+'"'+(q.passage_id===pick?' selected':'')+'>'+(r?'✓ ':'')+'第'+q.kai+'回 '+esc(q.diff)+'「'+esc(title(q))+'」'+(r?' '+r[1]+'/'+r[2]+(r[3]||''):'')+'</option>';}).join('')+'</select>'
      +'<button type="button" id="YPR" style="'+B+'background:#b0507f">&#128424; 印刷する</button><button type="button" id="YGO" style="'+B+'background:#2558c8">答えを入れる</button></div>';
    g('YPR').onclick=function(){doPrint(g('YSEL').value);};
    g('YGO').onclick=function(){start(g('YSEL').value);};
  }
  function safe(f){try{f();}catch(e){if(window.console)console.log('yomi',e);}}
  ['shP','setProf','rnW'].forEach(function(n){var o=window[n];if(typeof o!=='function')return;window[n]=function(){var r=o.apply(this,arguments);safe(card);return r;};});
  window.YOMI={list:list,build:build,start:start,card:card};
})();
