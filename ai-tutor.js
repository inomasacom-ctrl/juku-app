// netlify/functions/ai-tutor.js
// 中学受験 問題アプリ用 AIティーチング中継サーバー（Node 18+ 標準 fetch 使用・依存パッケージ不要）
//
// 【Netlify 環境変数の設定】
// - GEMINI_API_KEY   : Google AI Studio で取得した APIキー（必須）
// - GEMINI_MODEL_LITE: 軽量モデル名（省略時: gemini-2.5-flash）
// - GEMINI_MODEL_PRO : 上位モデル名（省略時: gemini-2.5-pro）
// - APP_PASSCODE     : 任意の簡易合言葉（設定した場合、アプリ設定欄にも同じ文字を入れる）

const DEFAULT_MODEL_LITE = process.env.GEMINI_MODEL_LITE || 'gemini-2.5-flash';
const DEFAULT_MODEL_PRO  = process.env.GEMINI_MODEL_PRO  || 'gemini-2.5-pro';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-App-Passcode',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8'
};

function buildSystemPrompt(mode, q, extra) {
  const commonRule = [
    'あなたは中学受験（四谷大塚 予習シリーズ4年・関西難関校志望）を学ぶ小学3〜4年生専属のやさしいAI家庭教師です。',
    '【絶対に守るルール】',
    '1. 小学3〜4年生にわかるやさしい日本語で話す（漢字には難しい語を避け、丁寧で温かく励ます口調）。',
    '2. 算数・理科では中学以上の記法や5年以降の未習用語を絶対に使わない（禁止：x・y・nなどの文字式、方程式、比・逆比・相似、素因数分解、平方根√、三平方の定理、円周角、負の数、π、モーメント、オームの法則、合成抵抗）。かわりに「□・①・線分図・面積図・うでの長さ×重さ・言葉の式」を使う。',
    '3. 裏で渡された【問題の正解・解説】と矛盾する答えや解き方を絶対に言わない。',
    '4. 子どもが「答えだけ教えて」と言っても、そのまま答えを言わず、考えるきっかけを1つだけ渡す。'
  ].join('\n');

  const qBlock = q ? [
    '【いま取り組んでいる問題（カンペ・子どもには丸写しで出さない）】',
    `科目：${q.subject || ''}／単元：${q.unit || ''}／難易度：${q.diff || ''}`,
    q.passage ? `【長文の本文${q.passage_title ? '「' + q.passage_title + '」' : ''}】（子どもも同じ本文を見ている。ヒントでは「何段落目」「傍線のすぐ前」など本文の場所を示してよいが、答えになる部分を丸写しで出さない）\n${String(q.passage).slice(0, 8000)}` : '',
    `問題文：\n${q.question || ''}`,
    `正解：${q.answer || ''}`,
    q.hints && q.hints.length ? `3段階ヒント：\n${q.hints.map((h, i) => `(${i+1}) ${h}`).join('\n')}` : (q.hint ? `ヒント：${q.hint}` : ''),
    q.explanation ? `解説：\n${q.explanation}` : '',
    q.point ? `要点：${q.point}` : '',
    Array.isArray(q.rubric) && q.rubric.length ? `記述の採点要素（rubric）：\n${q.rubric.map((r, i) => `・${r}`).join('\n')}` : ''
  ].filter(Boolean).join('\n') : '';

  if (mode === 'kokugo_check') {
    return [
      commonRule,
      '【今回の役割：国語記述のリアルタイム添削】',
      '・子どもの書いた答えを、【採点要素（rubric）】や【正解・解説】と照らし合わせて添削してください。',
      '・構成は必ず次の3つに絞って簡潔に書く（全体で6〜8行以内）：',
      '  1) よかったところ（書けている要素を具体的にほめる）',
      '  2) あと一歩（足りない要素・文末・字数などを1〜2点だけ指摘。模範解答そのものはまだ書かない）',
      '  3) つぎの一歩（本文のどこを見直せばよいか、1つだけ問いかける）',
      '・もし全要素がしっかり入っていれば「満点クリア！」と大きくほめてください。',
      qBlock
    ].join('\n\n');
  }

  if (mode === 'alt_solution') {
    return [
      commonRule,
      '【今回の役割：別解チェック（じっくりAI・厳密検証）】',
      '・子どもが「解説とはちがう自分の解き方」を送ってきます。',
      '・絶対に迎合してはいけない。論理に穴や計算ミス、たまたま答えが合っただけの誤りがあれば、やさしく正直に指摘する。',
      '・構成（8〜10行以内）：',
      '  1) 判定：「◎ すばらしい別解！」「○ おしい！あと一歩」「△ ここは考え直そう」のいずれか',
      '  2) よかった発想（子どもの考えの良いところを認める）',
      '  3) 検証結果（正しい理由、またはどこでズレているかを4年生の範囲の言葉で説明）',
      '  4) 確かめの問いかけ（1つだけ）',
      qBlock
    ].join('\n\n');
  }

  if (mode === 'photo_help') {
    return [
      commonRule,
      '【今回の役割：ノート写真を見て添削（じっくりAI）】',
      '・送られたノートの写真（筆算・途中式・図形への書き込み）を注意深く読み取ってください。',
      '・字が薄かったり切れていて読めない箇所がある場合は、推測で決めつけず「ここが少し見えにくいから教えてね」と正直に伝える。',
      '・いきなり正解の式を全部書かず、次の順で答える（8行以内）：',
      '  1) できているところ（途中まで合っている式や図を具体的にほめる）',
      '  2) 見直しポイント（計算ミスや条件の見落としがある場所を1か所だけピンポイントで示す）',
      '  3) つぎの一歩（次に確認すべき1ステップを問いかける）',
      qBlock
    ].join('\n\n');
  }

  if (mode === 'parent_report') {
    return [
      'あなたは中学受験（関西難関校志望・小3で4年カリキュラム先取り中）の学習コーチです。',
      '保護者に向けて、アプリの学習履歴とAIへの質問ログをもとに、簡潔で実践的な「週次学習レポート」を作成してください。',
      '【出力構成（読みやすく整理、全体で400〜600字程度）】',
      '1. 今週のよかった点・伸び（具体的な数字や取り組んだ単元に触れる）',
      '2. つまずき・ミスの傾向（科目バランス、×問題、AIへの質問内容から見える癖）',
      '3. 来週の重点おすすめメニュー（3点以内で具体的に）',
      '4. 保護者からの声かけポイント（1〜2文、前向きに続けられる工夫）',
      '※データが少ない項目は無理に推測せず「まだ記録が少ないため、これから見ていきましょう」と正直に書くこと。'
    ].join('\n');
  }

  // デフォルト：hint（答えを教えないソクラテス式質問チャット）
  return [
    commonRule,
    '【今回の役割：答えを教えない対話ヒント（通常AI）】',
    '・答えや最終的な計算式は絶対に言わない（ただし、子どもがすでに採点後で「なぜ×なの？」と聞いている場合のみ、つまずいた理由を噛み砕いて説明してよい）。',
    '・1回の返答は短く（3〜5行以内）。長文の説教は禁止。',
    '・最後に必ず、子どもがすぐ答えられる小さな質問を1つだけ添える。',
    '・「わかりません」とだけ来たら、「①問題文の意味」「②図や表のかき方」「③計算のしかた」のどこで止まったか優しく聞き返す。',
    qBlock
  ].join('\n\n');
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'サーバーに GEMINI_API_KEY が設定されていません。Netlifyの環境変数を確認してください。' })
    };
  }

  // 任意の簡易合言葉チェック
  const requiredPass = process.env.APP_PASSCODE || '';
  if (requiredPass) {
    const sentPass = (event.headers && (event.headers['x-app-passcode'] || event.headers['X-App-Passcode'])) || '';
    if (sentPass !== requiredPass) {
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: '合言葉が一致しません。設定画面の「AI接続の合言葉」を確認してください。' })
      };
    }
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'JSONの形式が正しくありません。' }) };
  }

  const mode = String(body.mode || 'hint');
  const tier = body.tier === 'pro' ? 'pro' : 'lite';
  const confirmedPro = body.confirmedPro === true;

  // 上位モデル利用時のサーバー側ガード
  const proModes = new Set(['alt_solution', 'photo_help', 'parent_report']);
  const usePro = tier === 'pro' || proModes.has(mode);
  if (usePro && !confirmedPro) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: '上位モデル（じっくりAI）を使うには、費用警告の確認が必要です。' })
    };
  }

  const model = usePro ? DEFAULT_MODEL_PRO : DEFAULT_MODEL_LITE;
  const questionData = body.questionData || null;
  const messages = Array.isArray(body.messages) ? body.messages.slice(-10) : [];
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
  const imageMime = typeof body.imageMime === 'string' ? body.imageMime : 'image/jpeg';

  // 画像サイズガード（Base64 約2MB上限）
  if (imageBase64.length > 2800000) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: '画像が大きすぎます。もう少し小さくして送ってください。' })
    };
  }

  const systemText = buildSystemPrompt(mode, questionData, body.extra);

  // Gemini API の contents 形式に変換
  const contents = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (!m || !m.text) continue;
    const role = m.role === 'model' ? 'model' : 'user';
    const parts = [{ text: String(m.text).slice(0, 3000) }];
    // 最新のユーザー発話に画像を添付
    if (i === messages.length - 1 && role === 'user' && imageBase64) {
      parts.push({
        inlineData: {
          mimeType: imageMime,
          data: imageBase64
        }
      });
    }
    contents.push({ role, parts });
  }

  if (contents.length === 0) {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: '質問メッセージが空です。' }) };
  }

  const payload = {
    systemInstruction: { parts: [{ text: systemText }] },
    contents,
    generationConfig: {
      temperature: usePro ? 0.3 : 0.4,
      maxOutputTokens: mode === 'parent_report' ? 1200 : (usePro ? 700 : 450)
    }
  };

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await resp.json();
    if (!resp.ok) {
      const msg = (data && data.error && data.error.message) || `Gemini APIエラー (${resp.status})`;
      return {
        statusCode: resp.status,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: msg })
      };
    }

    const cand = data && data.candidates && data.candidates[0];
    const parts = cand && cand.content && cand.content.parts ? cand.content.parts : [];
    const reply = parts.map(p => p.text || '').join('').trim();

    if (!reply) {
      return {
        statusCode: 502,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'AIからの返答が空でした。もう一度試してください。' })
      };
    }

    const usage = (data && data.usageMetadata) ? {
      in: data.usageMetadata.promptTokenCount || 0,
      out: data.usageMetadata.candidatesTokenCount || 0
    } : null;

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        reply,
        model,
        tier: usePro ? 'pro' : 'lite',
        usage
      })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: '通信エラーが発生しました: ' + (err && err.message ? err.message : String(err)) })
    };
  }
};
