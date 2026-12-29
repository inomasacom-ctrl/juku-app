/* ===== 学習データの自動クラウド同期（study_sync.js） =====
   index.html・honban.html・zentoushou.html（中学受験）／eiken.html（英検）／kids_en.html（こども英語）／zukei.html（かんがえるパズル）で、
   ほかの script のあと（study_logger.js のあと）に1行で読み込む。本体のコード・保存キーは変えない。

   ・「アプリ × 学習者」ごとに、localStorage の学習データをまとめて GAS（スプレッドシートの「同期」シート）に保存する
       juken_1 / juken_2（中学受験）、eiken_1 / eiken_2（英検）、kids_3（こども英語）、zukei_3（かんがえるパズル）
   ・読み込み（プル）：開いたとき、画面にもどったとき、学習者を切りかえたとき。
       クラウドのほうが新しく、この端末で同期のあとに勉強していなければ、端末に反映してページを読み直す
       （解いている途中なら、終わるまで待つ）
   ・保存（プッシュ）：最後に記録が変わってから15秒たったとき、画面が隠れた・ページを離れたとき。
       中身が前回と同じなら送らない
   ・安全装置
       ① 起動して最初の読み込みが終わるまでは保存しない（オフラインなら、つながって読み込めるまで保存しない）
       ② 学習の記録がない（初期状態）の端末からは保存しない
       ③ GAS は、届いた更新時刻（ts）がシートより新しいときだけ上書きする
       ④ 両方の端末で勉強していた（競合）ときは、あとで勉強したほうを使い、もう一方は端末に「予備」として残す
          （設定画面の「学習データの同期」カードから元に戻せる）
       ⑤ はじめてこの端末で同期するとき、端末とクラウドの両方に記録があれば、どちらを使うか確認する
   ・端末に保存するもの：sync_meta（同期の状態）、sync_bak_{キー}（競合などの予備）、sync_bak2_{キー}（直前の置きかえ前の予備・v3）、sync_dev（端末ID）
   ・v3：クラウドの記録で置きかえるときは、いつも置きかえ前の記録を予備に残す */
(function(){
  'use strict';
  /* ===== 設定（URL は study_logger.js と同じ値） ===== */
  var URL_ = 'https://script.google.com/macros/s/AKfycbxx5tzk4-OxMRn0CrmcDDCrgaE5zI8azRFCUI9P2XUGgtb_xU3OoHZachU5QGA_CynWyg/exec';
  /* 合言葉はここには書かない（GitHub はだれでも見られるため）。端末に保存した slog_pass を使う（入れる画面は study_logger.js） */
  function pass(){return rd('slog_pass')||'';}
  var VER = '4', DEBOUNCE = 15000, DEBOUNCE_GET = 60000, PULL_TIMEOUT = 20000, PART = 5000;

  var LS = window.localStorage;
  var _set = Storage.prototype.setItem, _rem = Storage.prototype.removeItem, _get = Storage.prototype.getItem;
  function rd(k){try{return _get.call(LS,k);}catch(e){return null;}}
  function wr(k,v){try{_set.call(LS,k,v);}catch(e){}}
  function rm(k){try{_rem.call(LS,k);}catch(e){}}
  function jp(s,d){try{var o=JSON.parse(s);return o==null?d:o;}catch(e){return d;}}
  function pad(n){return ('0'+n).slice(-2);}
  function tstr(t){if(!t)return '—';var d=new Date(t);return (d.getMonth()+1)+'/'+d.getDate()+' '+pad(d.getHours())+':'+pad(d.getMinutes());}

  /* ---------- どのアプリのページか ---------- */
  var path = location.pathname;
  var GROUP = /eiken\.html/i.test(path) ? 'eiken' : /kids_en\.html/i.test(path) ? 'kids' : /zukei\.html/i.test(path) ? 'zukei' : 'juken';
  function learner(){
    if(GROUP==='kids'||GROUP==='zukei')return 3;
    var p = parseInt(rd('jprof')||'1',10); return p===2?2:1;
  }
  function cloudKey(P){return GROUP+'_'+(P||learner());}

  /* ---------- 同期するキー ----------
     学習者ごとのキーは「名前_学習者番号」のものを全部（新しい機能のキーが増えても自動で入る）。
     端末ごとの設定（ペンの種類・保護者の暗証番号など）は入れない */
  var SHARED = {
    juken: ['jth3','jdd3','jtm3','jsrn3','trDone'],
    eiken: ['ek_cfg','ek_wcfg'],
    kids:  ['kd_st'],
    zukei: ['kz_st']
  };
  function isMine(k,P){
    if(!k)return false;
    if(SHARED[GROUP].indexOf(k)>=0)return true;
    if(GROUP==='juken'){var m=/^(j[a-z]+\d*|honban_hist)_(\d)$/.exec(k);return !!m&&+m[2]===P&&!/^jai_/.test(k);}
    if(GROUP==='eiken'){var m2=/^ek_[a-z]+_(\d)$/.exec(k);return !!m2&&+m2[1]===P;}
    return false;
  }
  function allKeys(){var a=[];try{for(var i=0;i<LS.length;i++)a.push(LS.key(i));}catch(e){}return a;}
  /* 送るデータ：{キー: localStorage の文字列}。キーの順をそろえて、同じ中身なら同じ文字列になるようにする */
  function collect(P){
    P=P||learner();var ks=allKeys().filter(function(k){return isMine(k,P);}).sort(),o={};
    ks.forEach(function(k){
      var v=rd(k);if(v==null)return;
      if(/^jkl3_/.test(k)){var L=jp(v,null);if(L&&typeof L==='object'){delete L.rep;v=JSON.stringify(L);}}   // 判定ミスの線（大きい）は送らない
      o[k]=v;
    });
    return o;
  }
  function blobStr(o){var ks=Object.keys(o).sort(),r={};ks.forEach(function(k){r[k]=o[k];});return JSON.stringify(r);}
  function hash(s){var h=5381,i=s.length;while(i)h=(h*33)^s.charCodeAt(--i);return (h>>>0).toString(36)+'.'+s.length;}
  /* 学習の記録があるか（初期状態の端末からは保存しない・初期状態なら確認なしでクラウドを使う） */
  function hasProgress(o,P){
    P=P||learner();var n=function(s){var x=jp(s,null);return x;},cnt=function(x){if(!x)return 0;if(x.length!=null)return x.length;var c=0;for(var k in x)c++;return c;};
    // 今日の復習（jsr3）は、開いただけで自動で入ることがあるので数えない
    if(GROUP==='juken'){var st=n(o['jst3_'+P]);return !!((st&&st.total>0)||cnt(n(o['jhi3_'+P]))||cnt(n(o['jwr3_'+P]))||cnt(n(o['honban_hist_'+P]))||cnt((n(o['jzt3_'+P])||{}).h)||cnt((n(o['jzt3_'+P])||{}).q));}
    if(GROUP==='eiken'){var a=n(o['ek_st_'+P]),b=n(o['ek_wst_'+P]),c=n(o['ek_ls_'+P]);return !!((a&&a.total>0)||(b&&b.total>0)||(c&&c.st&&c.st.t>0));}
    if(GROUP==='kids'){var k=n(o.kd_st);return !!(k&&(cnt(k.intro)||cnt(k.stk)));}
    if(GROUP==='zukei'){var z=n(o.kz_st);return !!(z&&(cnt(z.rec)||cnt(z.stk)||cnt(z.days)));}
    return false;
  }

  /* ---------- 同期の状態（端末に保存） ---------- */
  function metaAll(){return jp(rd('sync_meta'),{})||{};}
  function meta(k){return metaAll()[k]||{};}
  function setMeta(k,m){var a=metaAll();a[k]=m;wr('sync_meta',JSON.stringify(a));}
  function device(){var d=rd('sync_dev');if(!d){d=(/iPad|Macintosh.*Mobile|iPad/.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform))?'iPad':/iPhone/.test(navigator.userAgent)?'iPhone':/Android/.test(navigator.userAgent)?'Android':'PC')+'-'+Math.random().toString(36).slice(2,7);wr('sync_dev',d);}return d;}

  var ST={state:'wait',first:false,pullOk:false,pullKey:'',busy:false,last:0,msg:'',pendingApply:null};

  /* LZString（lz-string 1.4.4 の compressToEncodedURIComponent / decompressFromEncodedURIComponent を ES5 で書き直したもの。WTFPL） */
  var LZS=(function(){
    var K='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$',RV={};
    for(var i=0;i<K.length;i++)RV[K.charAt(i)]=i;
    function comp(u,bits,gc){
      if(u==null)return '';
      var i,v,dict={},create={},c='',wc='',w='',enl=2,dsz=3,nb=2,data=[],dv=0,dp=0,ii;
      for(ii=0;ii<u.length;ii++){
        c=u.charAt(ii);
        if(!Object.prototype.hasOwnProperty.call(dict,c)){dict[c]=dsz++;create[c]=true;}
        wc=w+c;
        if(Object.prototype.hasOwnProperty.call(dict,wc)){w=wc;}
        else{
          if(Object.prototype.hasOwnProperty.call(create,w)){
            if(w.charCodeAt(0)<256){
              for(i=0;i<nb;i++){dv=(dv<<1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;}
              v=w.charCodeAt(0);
              for(i=0;i<8;i++){dv=(dv<<1)|(v&1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=v>>1;}
            }else{
              v=1;
              for(i=0;i<nb;i++){dv=(dv<<1)|v;if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=0;}
              v=w.charCodeAt(0);
              for(i=0;i<16;i++){dv=(dv<<1)|(v&1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=v>>1;}
            }
            enl--;if(enl==0){enl=Math.pow(2,nb);nb++;}
            delete create[w];
          }else{
            v=dict[w];
            for(i=0;i<nb;i++){dv=(dv<<1)|(v&1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=v>>1;}
          }
          enl--;if(enl==0){enl=Math.pow(2,nb);nb++;}
          dict[wc]=dsz++;w=String(c);
        }
      }
      if(w!==''){
        if(Object.prototype.hasOwnProperty.call(create,w)){
          if(w.charCodeAt(0)<256){
            for(i=0;i<nb;i++){dv=(dv<<1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;}
            v=w.charCodeAt(0);
            for(i=0;i<8;i++){dv=(dv<<1)|(v&1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=v>>1;}
          }else{
            v=1;
            for(i=0;i<nb;i++){dv=(dv<<1)|v;if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=0;}
            v=w.charCodeAt(0);
            for(i=0;i<16;i++){dv=(dv<<1)|(v&1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=v>>1;}
          }
          enl--;if(enl==0){enl=Math.pow(2,nb);nb++;}
          delete create[w];
        }else{
          v=dict[w];
          for(i=0;i<nb;i++){dv=(dv<<1)|(v&1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=v>>1;}
        }
        enl--;if(enl==0){enl=Math.pow(2,nb);nb++;}
      }
      v=2;
      for(i=0;i<nb;i++){dv=(dv<<1)|(v&1);if(dp==bits-1){dp=0;data.push(gc(dv));dv=0;}else dp++;v=v>>1;}
      while(true){dv=(dv<<1);if(dp==bits-1){data.push(gc(dv));break;}else dp++;}
      return data.join('');
    }
    function decomp(length,resetValue,getNext){
      var dict=[],next,enl=4,dsz=4,nb=3,entry='',result=[],i,w,bits,resb,maxp,power,c,
          data={val:getNext(0),position:resetValue,index:1};
      for(i=0;i<3;i++)dict[i]=i;
      bits=0;maxp=Math.pow(2,2);power=1;
      while(power!=maxp){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNext(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}
      switch(next=bits){
        case 0:bits=0;maxp=Math.pow(2,8);power=1;while(power!=maxp){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNext(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}c=String.fromCharCode(bits);break;
        case 1:bits=0;maxp=Math.pow(2,16);power=1;while(power!=maxp){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNext(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}c=String.fromCharCode(bits);break;
        case 2:return '';
      }
      dict[3]=c;w=c;result.push(c);
      while(true){
        if(data.index>length)return '';
        bits=0;maxp=Math.pow(2,nb);power=1;
        while(power!=maxp){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNext(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}
        switch(c=bits){
          case 0:bits=0;maxp=Math.pow(2,8);power=1;while(power!=maxp){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNext(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}dict[dsz++]=String.fromCharCode(bits);c=dsz-1;enl--;break;
          case 1:bits=0;maxp=Math.pow(2,16);power=1;while(power!=maxp){resb=data.val&data.position;data.position>>=1;if(data.position==0){data.position=resetValue;data.val=getNext(data.index++);}bits|=(resb>0?1:0)*power;power<<=1;}dict[dsz++]=String.fromCharCode(bits);c=dsz-1;enl--;break;
          case 2:return result.join('');
        }
        if(enl==0){enl=Math.pow(2,nb);nb++;}
        if(dict[c]){entry=dict[c];}
        else{if(c===dsz){entry=w+w.charAt(0);}else{return null;}}
        result.push(entry);
        dict[dsz++]=w+entry.charAt(0);enl--;w=entry;
        if(enl==0){enl=Math.pow(2,nb);nb++;}
      }
    }
    return {
      enc:function(s){if(s==null)return '';return comp(s,6,function(a){return K.charAt(a);});},
      dec:function(s){if(s==null)return '';if(s=='')return null;s=s.replace(/ /g,'+');return decomp(s.length,32,function(i){return RV[s.charAt(i)];});}
    };
  })();
  
  /* ---------- 通信 ---------- */
  function qs(p){var a=['_='+Date.now()];for(var k in p)a.push(k+'='+encodeURIComponent(p[k]));return URL_+(URL_.indexOf('?')<0?'?':'&')+a.join('&');}
  function jsonp(p,cb){
    var name='__ssync'+Date.now()+Math.floor(Math.random()*1e4),s=document.createElement('script'),done=false;
    var fin=function(d){if(done)return;done=true;clearTimeout(t);try{delete window[name];}catch(e){window[name]=undefined;}if(s.parentNode)s.parentNode.removeChild(s);cb(d);};
    window[name]=function(d){fin(d||{ok:false,error:'empty'});};
    var t=setTimeout(function(){fin({ok:false,error:'timeout'});},PULL_TIMEOUT);
    s.onerror=function(){fin({ok:false,error:'network'});};
    p.cb=name;s.src=qs(p);(document.head||document.body).appendChild(s);
  }
  function getJSON(p,cb){
    if(!window.fetch){jsonp(p,cb);return;}
    var done=false,ac=null;try{ac=new AbortController();}catch(e){}
    var tm=setTimeout(function(){if(ac)try{ac.abort();}catch(e){}},PULL_TIMEOUT);
    var o={method:'GET',credentials:'omit',cache:'no-store',redirect:'follow'};if(ac)o.signal=ac.signal;
    fetch(qs(p),o).then(function(r){return r.json();}).then(function(d){clearTimeout(tm);if(done)return;done=true;cb(d||{ok:false});})
      .catch(function(){clearTimeout(tm);if(done)return;done=true;jsonp(p,cb);});
  }
  /* 保存：まず返事の読める POST。POST が届かない端末（iPad の Safari など）では、
     読み込みと同じ GET で、圧縮したデータを小分けにして送る（sync_part を何回か → sync_commit）。
     POST がだめだった端末は、1日のあいだ GET を使う（sync_tr） */
  var DIAG={how:'',err:'',size:0,parts:0,at:0};
  function trGet(){var t=jp(rd('sync_tr'),null);return !!(t&&t.m==='get'&&Date.now()-t.at<86400000);}
  function putViaGet(body,cb){
    var z=LZS.enc(body.data),n=Math.max(1,Math.ceil(z.length/PART)),id=Date.now().toString(36)+Math.random().toString(36).slice(2,6),i=0;
    DIAG.parts=n;
    var nx=function(){
      if(i>=n){getJSON({action:'sync_commit',pass:pass(),key:body.key,id:id,n:n,ts:body.ts,device:body.device,len:body.data.length},function(r){
        if(!(r&&r.ok))DIAG.err='GET分割：まとめで失敗（'+((r&&r.error)||'?')+'）';cb(r||{ok:false});});return;}
      getJSON({action:'sync_part',pass:pass(),key:body.key,id:id,i:i,n:n,part:z.slice(i*PART,(i+1)*PART)},function(r){
        if(!(r&&r.ok)){DIAG.err='GET分割：'+(i+1)+'/'+n+'回目で失敗（'+((r&&r.error)||'?')+'）';cb({ok:false,error:'part'});return;}
        i++;nx();});
    };
    nx();
  }
  function postJSON(body,cb){
    var txt=JSON.stringify(body);DIAG={how:'',err:'',size:body.data.length,parts:0,at:Date.now()};
    var viaGet=function(why){DIAG.how='GET分割';if(why)DIAG.err=why;
      putViaGet(body,function(r){if(r&&r.ok){DIAG.err='';wr('sync_tr',JSON.stringify({m:'get',at:Date.now()}));}cb(r);});};
    if(!window.fetch||trGet()){viaGet('');return;}
    var done=false,ac=null;try{ac=new AbortController();}catch(e){}
    var tm=setTimeout(function(){if(ac)try{ac.abort();}catch(e){}},PULL_TIMEOUT);
    var o={method:'POST',body:txt,headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow'};if(ac)o.signal=ac.signal;
    fetch(URL_,o).then(function(r){return r.json();}).then(function(d){clearTimeout(tm);if(done)return;done=true;
        if(d&&d.ok){DIAG.how='POST';cb(d);}else viaGet('POSTの返事：'+((d&&d.error)||'?'));})
      .catch(function(e){clearTimeout(tm);if(done)return;done=true;viaGet('POSTが届かない（'+String(e&&e.message||e).slice(0,40)+'）');});
  }

  /* ---------- 小さな表示 ---------- */
  var TB=null,TT=null;
  function toast(t,keep){
    try{
      if(!TB){TB=document.createElement('div');TB.style.cssText='position:fixed;right:8px;bottom:8px;z-index:9998;font-size:11px;line-height:1.4;padding:3px 10px;border-radius:10px;background:rgba(40,50,70,.78);color:#fff;pointer-events:none;transition:opacity .4s;font-family:inherit';document.body.appendChild(TB);}
      TB.textContent=t;TB.style.opacity='1';clearTimeout(TT);
      if(!keep)TT=setTimeout(function(){TB.style.opacity='0';},2500);
    }catch(e){}
  }
  /* 解いている途中か：学習ログのセッションが開いていて、最後の保存から10分以内なら「途中」
     （途中でアプリを離れて、別の端末で勉強したあとにもどってきたときは、10分たっていれば反映する） */
  var lastW=Date.now();
  function idle(){try{return !(window.SLOG&&typeof window.SLOG._cur==='function'&&window.SLOG._cur())||Date.now()-lastW>600000;}catch(e){return true;}}

  /* ---------- 反映 ---------- */
  function apply(key,res,why,force){
    if(key!==cloudKey())return;
    if(!idle()){ST.pendingApply={key:key,res:res,why:why,force:force};ST.msg='解いている途中なので、終わってから反映します';card();return;}
    var o=jp(res.data,{}),P=learner(),cur=collect(),curS=blobStr(cur);
    // 置きかえる前のこの端末の記録は、必ず予備に残す（v3）。
    // 競合・はじめての同期・予備に戻すときの予備（sync_bak_）とは別の「直前の置きかえ前」（sync_bak2_）に入れる
    if(hasProgress(cur)&&curS!==res.data){var b1=jp(rd('sync_bak_'+key),null);if(!b1||b1.data!==curS)backup2(key,curS,+meta(key).ts||0);}
    // 端末側にあって、クラウドにないキーは消す（別の端末でリセットした場合など）
    Object.keys(cur).forEach(function(k){if(!(k in o))rm(k);});
    Object.keys(o).forEach(function(k){
      var v=o[k];
      if(/^jkl3_/.test(k)){var L=jp(v,{}),old=jp(rd(k),{});if(old&&old.rep)L.rep=old.rep;v=JSON.stringify(L);}   // この端末の判定ミスの線は残す
      wr(k,v);
    });
    setMeta(key,force?{ts:+res.ts,h:'',mt:Date.now(),dev:''}:{ts:+res.ts,h:hash(blobStr(o)),mt:0,dev:res.device||''});
    ST.pendingApply=null;
    try{sessionStorage.setItem('sync_msg',why||'最新にしました');}catch(e){}
    (window.SYNC_RELOAD||function(){location.reload();})();
  }
  function backup(key,data,ts,from){safeWr('sync_bak_'+key,JSON.stringify({key:key,ts:ts,at:Date.now(),from:from,data:data}));}
  function backup2(key,data,ts){safeWr('sync_bak2_'+key,JSON.stringify({key:key,ts:ts,at:Date.now(),from:'置きかえ前のこの端末',data:data}));}
  /* 予備を書くと端末の保存容量（約5MB）が足りなくなり、アプリ本体の保存が失敗するおそれがあるので、
     予備を入れたあとも 3.5MB 以下におさまるときだけ書く */
  function lsSize(){var n=0;try{for(var i=0;i<LS.length;i++){var k=LS.key(i);n+=k.length+(rd(k)||'').length;}}catch(e){}return n*2;}
  function safeWr(k,v){var old=(rd(k)||'').length*2;if(lsSize()-old+v.length*2>3.5*1024*1024){ST.msg='端末の容量が足りないため、予備を残せませんでした';return false;}wr(k,v);return rd(k)===v;}

  /* ---------- 読み込み（プル） ---------- */
  function pull(cb){
    var key=cloudKey();
    if(!URL_){ST.state='off';card();return;}
    if(!pass()){   // 合言葉がまだ：オフラインと同じあつかい（記録は端末に残り、入れたあとに同期する）
      ST.first=true;ST.state='offline';ST.msg='合言葉がまだ入っていません（上のカードの「🔑 合言葉を入れる」から）';card();
      try{if(window.SLOG&&window.SLOG._need)window.SLOG._need('nopass');}catch(e){}
      if(cb)cb(false);return;
    }
    if(ST.busy){if(cb)setTimeout(function(){pull(cb);},1500);return;}
    ST.busy=true;ST.state='sync';card();toast('☁ 同期中…',true);
    getJSON({action:'sync_get',pass:pass(),key:key},function(res){
      ST.busy=false;ST.first=true;
      if(key!==cloudKey()){pull(cb);return;}   // 読み込み中に学習者が変わった
      if(!res||!res.ok){
        ST.state='offline';ST.msg=res&&res.error==='auth'?'合言葉がちがいます':'オフライン（つながったら同期します）';card();toast('☁ オフライン');
        try{if(res&&res.error==='auth'&&window.SLOG&&window.SLOG._need)window.SLOG._need('auth');}catch(e){}
        if(cb)cb(false);return;
      }
      ST.pullOk=true;ST.pullKey=key;ST.last=Date.now();ST.state='ok';ST.msg='';
      var m=meta(key),cur=collect(),curS=blobStr(cur),curH=hash(curS),dirty=m.mt>0;
      if(!res.exists){
        card();toast('☁ 最新です');
        if(hasProgress(cur))push('first');
        if(cb)cb(true);return;
      }
      var cloudO=jp(res.data,{}),cloudH=hash(blobStr(cloudO));
      if(cloudH===curH){setMeta(key,{ts:+res.ts,h:curH,mt:0,dev:res.device||''});card();toast('☁ 最新です');if(cb)cb(true);return;}
      if(m.ts&&+res.ts<=+m.ts){   // クラウドは前に同期したときのまま → この端末の変更を保存
        card();toast('☁ 最新です');if(curH!==m.h||m.mt>0)push('changed');if(cb)cb(true);return;
      }
      // ここから：クラウドのほうが新しい
      if(!hasProgress(cur)){apply(key,res,'クラウドの記録を読み込みました');return;}
      // zukei.html は 12/26〜29 に同期の行がぬけていて、そのあいだの記録に印（mt）がない。黙って置きかえず、確認する
      if(!m.ts||(GROUP==='zukei'&&!dirty&&m.h&&curH!==m.h)){   // この端末ではじめての同期で、両方に記録がある
        var useCloud=window.confirm('【学習データの同期】\n'+label(key)+'の記録が、この端末とクラウド（'+(res.device||'別の端末')+'・'+tstr(+res.ts)+' 更新）の両方にあります。\n\nOK：クラウドの記録を使う（この端末の記録は予備として残します）\nキャンセル：この端末の記録をクラウドに保存する');
        if(useCloud){backup(key,curS,0,'この端末');apply(key,res,'クラウドの記録を使いました（この端末の記録は予備に保存）');}
        else{backup(key,res.data,+res.ts,res.device||'クラウド');setMeta(key,{ts:+res.ts,h:'',mt:Date.now(),dev:''});card();push('choose');if(cb)cb(true);}
        return;
      }
      if(!dirty){apply(key,res,'最新にしました');return;}
      // 競合：両方で勉強していた → あとで勉強したほうを使い、もう一方は予備に残す
      if(+m.mt>+res.ts){backup(key,res.data,+res.ts,res.device||'クラウド');setMeta(key,{ts:+res.ts,h:m.h,mt:m.mt,dev:m.dev});ST.msg='別の端末の記録と重なりました。この端末の記録を使い、別の端末の分は予備に残しました';card();push('conflict');if(cb)cb(true);}
      else{backup(key,curS,+m.mt,'この端末');apply(key,res,'別の端末の新しい記録を使いました（この端末の分は予備に保存）');}
    });
  }

  /* ---------- 保存（プッシュ） ---------- */
  var PT=null,pushing=false;
  function push(why,beacon,P){
    var key=cloudKey(P);
    if(!URL_||!pass()||!ST.pullOk||ST.pullKey!==key)return;      // ① 読み込みが終わるまでは保存しない
    var o=collect(P);if(!hasProgress(o,P))return;       // ② 初期状態なら保存しない
    var s=blobStr(o),h=hash(s),m=meta(key);
    if(h===m.h&&!(m.mt>0)){return;}
    if(h===m.h){setMeta(key,{ts:m.ts,h:h,mt:0,dev:m.dev});return;}
    var ts=Math.max(Date.now(),(+m.ts||0)+1),body={action:'sync_put',pass:pass(),key:key,ts:ts,device:device(),data:s};
    if(beacon&&navigator.sendBeacon&&!trGet()){   // ページを離れるとき：届いたかは次に開いたときに確かめる（mt は残す）
      try{navigator.sendBeacon(URL_,new Blob([JSON.stringify(body)],{type:'text/plain;charset=UTF-8'}));}catch(e){}
      return;
    }
    if(pushing)return;pushing=true;ST.state='sync';card();
    postJSON(body,function(r){
      pushing=false;
      if(r&&r.ok&&r.applied){setMeta(key,{ts:+r.ts||ts,h:h,mt:0,dev:device()});ST.state='ok';ST.last=Date.now();ST.msg='';card();toast('☁ 保存しました');return;}
      if(r&&r.ok&&r.applied===false){ST.state='ok';card();pull();return;}   // ③ クラウドのほうが新しかった
      ST.state='offline';ST.msg='保存できませんでした（あとで送り直します）'+(DIAG.err?'：'+DIAG.err:'');card();
    });
  }
  function schedule(){clearTimeout(PT);PT=setTimeout(function(){push('debounce');},trGet()?DEBOUNCE_GET:DEBOUNCE);}

  /* ---------- 記録が変わったのを知る（本体の localStorage への保存を見張る） ---------- */
  var lastP=learner();
  function onWrite(k){
    lastW=Date.now();
    if(k==='jprof'){setTimeout(function(){var np=learner();if(np!==lastP){
      var op=lastP;lastP=np;clearTimeout(PT);
      if(meta(cloudKey(op)).mt>0)push('switch',false,op);   // 前の学習者の変更を先に保存
      ST.pullOk=false;pull();}},0);return;}
    if(!ST.first)return;            // 起動直後（最初の読み込みの返事が来る前）の書きこみは、勉強とはみなさない
    if(!isMine(k,learner()))return;
    var key=cloudKey(),m=meta(key);m.mt=Date.now();setMeta(key,m);schedule();
  }
  Storage.prototype.setItem=function(k,v){var r=_set.apply(this,arguments);if(this===LS)try{onWrite(String(k));}catch(e){}return r;};
  Storage.prototype.removeItem=function(k){var r=_rem.apply(this,arguments);if(this===LS)try{onWrite(String(k));}catch(e){}return r;};

  /* ---------- 設定画面のカード ---------- */
  function label(key){var g={juken:'中学受験',eiken:'英検',kids:'こども英語',zukei:'かんがえるパズル'}[key.split('_')[0]];return g+(/_[12]$/.test(key)?'（学習者'+key.slice(-1)+'）':'');}
  function card(){
    try{
      var sl=document.getElementById('SLOGCARD');if(!sl||!sl.parentNode)return;
      var c=document.getElementById('SYNCCARD');
      if(!c){c=document.createElement('div');c.id='SYNCCARD';c.className=sl.className||'card';c.style.marginTop='12px';sl.parentNode.insertBefore(c,sl.nextSibling);}
      var key=cloudKey(),m=meta(key);
      var baks=[['sync_bak_'+key,jp(rd('sync_bak_'+key),null)],['sync_bak2_'+key,jp(rd('sync_bak2_'+key),null)]].filter(function(x){return x[1]&&x[1].data;});
      var stx={wait:'確認中…',sync:'同期中…',ok:'✓ 最新',offline:'オフライン',off:'未設定'}[ST.state]||ST.state;
      var col=ST.state==='ok'?'#1d8c57':(ST.state==='offline'?'#b25e00':'#55606e');
      c.innerHTML='<div style="font-size:12px;font-weight:700;color:#6b7280;margin-bottom:6px">学習データの同期（v'+VER+'）</div>'
        +'<div style="font-size:13px;line-height:1.8">状態：<b style="color:'+col+'">'+stx+'</b>　'+label(key)+'<br>'
        +'最後に同期：'+tstr(m.ts?Math.max(+m.ts,ST.last):ST.last)+(m.mt>0?'　<span style="color:#b25e00">（この端末に未保存の変更あり）</span>':'')+'<br>'
        +'この端末：'+device()+(DIAG.at?'　最後の保存：'+(DIAG.how||'—')+'・'+Math.round(DIAG.size/1024)+'KB'+(DIAG.parts?'（'+DIAG.parts+'回に分けて）':''):'')+(ST.msg?'<br><span style="color:#b25e00">'+ST.msg+'</span>':'')+'</div>'
        +'<button type="button" id="SYNCNOW" style="margin-top:6px;padding:8px 12px;border-radius:8px;border:1px solid #c8d1dc;background:#fff;font-weight:700;font-family:inherit">今すぐ同期</button>'
        +baks.map(function(x,i){var bk=x[1];return '<div style="font-size:12px;color:#6b7280;margin-top:8px">予備'+(baks.length>1?(i+1):'')+'：'+bk.from+'の記録（'+tstr(bk.at)+' に保存）　<button type="button" class="SYNCBAK" data-k="'+x[0]+'" style="padding:4px 8px;border-radius:6px;border:1px solid #c8d1dc;background:#fff;font-size:12px;font-family:inherit">この予備に戻す</button></div>';}).join('');
      document.getElementById('SYNCNOW').onclick=function(){ST.msg='';pull(function(ok){if(ok)push('manual');});};
      [].forEach.call(c.querySelectorAll('.SYNCBAK'),function(b){b.onclick=function(){
        var bk=jp(rd(b.getAttribute('data-k')),null);if(!bk)return;
        if(!window.confirm('予備の記録（'+bk.from+'・'+tstr(bk.at)+' に保存）に戻します。いまの記録は、かわりに予備として残します。よろしいですか？'))return;
        var cur=blobStr(collect());backup(key,cur,Date.now(),'戻す前のこの端末');
        apply(key,{data:bk.data,ts:meta(key).ts||0,device:'予備'},'予備の記録に戻しました',true);   // 戻した記録は、あとでクラウドにも保存する
      };});
    }catch(e){}
  }

  /* ---------- 動かす ---------- */
  function boot(){
    try{var msg=sessionStorage.getItem('sync_msg');if(msg){sessionStorage.removeItem('sync_msg');setTimeout(function(){toast('☁ '+msg);},600);}}catch(e){}
    setTimeout(function(){pull();},800);
    setInterval(card,3000);
    setInterval(function(){
      if(ST.pendingApply&&idle())apply(ST.pendingApply.key,ST.pendingApply.res,ST.pendingApply.why,ST.pendingApply.force);
      else if(!ST.pullOk&&!ST.busy&&navigator.onLine!==false)pull();
      else if(meta(cloudKey()).mt>0&&!pushing)push('retry');
    },60000);
  }
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='hidden'){clearTimeout(PT);push('hide',true);}
    else setTimeout(function(){pull();},1200);
  });
  window.addEventListener('pagehide',function(){clearTimeout(PT);push('pagehide',true);});
  window.addEventListener('online',function(){setTimeout(function(){pull(function(ok){if(ok)push('online');});},2000);});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();

  window.SSYNC={ver:VER,key:cloudKey,state:function(){return ST;},pull:pull,push:push,collect:collect,_meta:meta};
})();
