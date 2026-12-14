/* LIAR : THE LAST WORD — 규칙 판정(순수 함수).
   서버 SQL(app_liar_*)과 같은 규칙을 쓴다. 시제품에서는 화면이, 실제 게임에서는 서버가 이 규칙으로 판정한다. */
(function (root) {
  /* 공백, 서식 문자(제로폭 등), ASCII 부호 전체, 일부 전각 부호 — 서버 liar.norm 과 같은 목록 */
  const PUNCT = /[\s\u3000\u200B-\u200F\u00AD\u2060\uFEFF!"#$%&'()*+,./:;<=>?@\[\\\]^_`{|}~·…「」『』\-]+/g;
  function norm(s) {
    return String(s == null ? '' : s).normalize('NFKC').trim().toLowerCase().replace(PUNCT, '');
  }
  /* 정답: 제시어 자체이거나, 그 단어의 별칭 목록에 명시된 말만 인정한다. */
  function isAnswer(word, aliases, guess) {
    const g = norm(guess);
    if (!g) return false;
    if (g === norm(word)) return true;
    return (aliases || []).some(a => norm(a) === g);
  }
  /* 유출 검사용 정규화(정답 비교용 norm 과 분리, 서버 liar.norm_leak 과 같음): 한글 음절과 영문 소문자만 남긴다. */
  function normLeak(s) {
    return String(s == null ? '' : s).normalize('NFKC').replace(/[^가-힣A-Za-z]+/g, '').toLowerCase();
  }
  const JOSA = ['이','가','은','는','을','를','도','만','에','의','로','와','과','랑','야','아','께','에서','까지','부터','처럼','보다','으로','이랑','이나','나','요','이요'];
  /* 힌트·채팅에 제시어(또는 별칭)가 들어 있으면 막는다(서버 liar.leaks 와 같음).
     두 글자 이상: 유출 검사용 정규화 후 포함되면 막는다.
     한 글자(눈, 배 …): 띄어 쓴 낱말이 그 글자이거나 "그 글자 + 조사"이면 막는다. */
  function leaksWord(word, aliases, text) {
    const t = normLeak(text);
    return [word].concat(aliases || []).some(w => {
      const n = normLeak(w);
      if (!n) return false;
      if ([...n].length >= 2) return t.includes(n);
      return String(text == null ? '' : text).normalize('NFKC').split(/[\t\n\v\f\r \u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+/).some(tok => {
        const k = normLeak(tok);
        return k === n || ([...k][0] === n && JOSA.includes([...k].slice(1).join('')));
      });
    });
  }
  /* 득표 집계: votes = [[voterId, targetId], ...]. 최다 득표자 기준, 과반 불필요. */
  function tally(votes) {
    const cnt = new Map();
    votes.forEach(([, t]) => { if (t != null) cnt.set(t, (cnt.get(t) || 0) + 1); });
    const max = Math.max(0, ...cnt.values());
    const top = [...cnt].filter(([, n]) => n === max && n > 0).map(([id]) => id);
    return { counts: cnt, max, top };
  }
  /* 투표 결과 → 다음 단계.
     revoted=false 이고 동률이면 'revote'(후보 = 동률자),
     revoted=true 이고 동률이거나 아무도 투표하지 않았으면 'liar_win',
     최다 득표자가 라이어가 아니면 'liar_win', 라이어면 'guess'. */
  function afterVote(votes, liarId, revoted) {
    const { top } = tally(votes);
    if (top.length === 0) return { next: 'liar_win', reason: 'no_votes' };
    if (top.length > 1) return revoted ? { next: 'liar_win', reason: 'tie_again' } : { next: 'revote', cands: top };
    return top[0] === liarId ? { next: 'guess', accused: top[0] } : { next: 'liar_win', reason: 'wrong_person', accused: top[0] };
  }
  const DEFAULT_TIMES = { hint: 20, discuss: 120, vote: 20, guess: 20 };
  const HINT_CHOICES = [15, 20, 30];
  const api = { norm, normLeak, isAnswer, leaksWord, tally, afterVote, DEFAULT_TIMES, HINT_CHOICES };
  if (typeof module !== 'undefined') module.exports = api; else root.LiarRules = api;
})(this);
