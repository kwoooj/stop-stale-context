// 출력 문장에 넣는 값(숫자·이름·경로) 뒤에 받침에 맞는 조사를 붙인다. 예: "30으로", "10이", "retryLimit을".
// 영어 낱말은 읽는 법이 낱말마다 달라 확실한 끝소리만 고르고, 모르겠으면 "을(를)"처럼 둘 다 적는다.

type Pair = "이/가" | "을/를" | "은/는" | "과/와" | "으로/로";
/** none: 받침 없음, rieul: ㄹ 받침, other: ㄹ 말고 다른 받침, unknown: 모름 */
type Coda = "none" | "rieul" | "other" | "unknown";

const VOWELS = "aeiou";
// 숫자를 끝까지 읽었을 때의 받침. 0은 영·십·백·천·만 모두 ㄹ 아닌 받침이다
const DIGIT: Record<string, Coda> = {
  "0": "other",
  "1": "rieul",
  "2": "none",
  "3": "other",
  "4": "none",
  "5": "none",
  "6": "other",
  "7": "rieul",
  "8": "rieul",
  "9": "none",
};

function latinCoda(word: string): Coda {
  const w = word.toLowerCase();
  const last = w.at(-1) ?? "";
  const prev = w.at(-2) ?? "";
  const prev2 = w.at(-3) ?? "";
  if (last === "l") return "rieul"; // url, yml
  if (last === "m" || last === "n") return "other"; // dryRun, json
  if (last === "g") return prev === "n" ? "other" : "none"; // string / log
  if (last === "k" && prev === "c") return "aiou".includes(prev2) ? "other" : "none"; // back / check
  if ("ptkc".includes(last)) {
    if (!VOWELS.includes(prev)) return "none"; // test, mark, help
    if (prev === "o" && (prev2 === "o" || prev2 === "u")) return "other"; // book, group
    if (prev === "u" && prev2 === "o") return "other"; // out
    return VOWELS.includes(prev2) ? "none" : "other"; // wait, boat / limit, commit, spec
  }
  if (last === "b") return "unknown"; // web(웹) / db(디비)
  return "none"; // 모음, s, d, x, y, …
}

function coda(word: string): Coda {
  const m = /[0-9A-Za-z가-힣]+$/.exec(word.replace(/[^0-9A-Za-z가-힣]+$/, ""));
  if (!m) return "unknown";
  const tail = m[0];
  const ch = tail.at(-1) ?? "";
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    return jong === 0 ? "none" : jong === 8 ? "rieul" : "other";
  }
  if (ch in DIGIT) return DIGIT[ch] ?? "unknown";
  return latinCoda(/[A-Za-z]+$/.exec(tail)?.[0] ?? ch);
}

/** word 뒤에 받침에 맞는 조사를 붙여 돌려준다. */
export function josa(word: string, pair: Pair): string {
  const [withCoda, withoutCoda] = pair.split("/") as [string, string];
  const c = coda(word);
  if (pair === "으로/로") {
    if (c === "unknown") return `${word}(으)로`;
    return word + (c === "other" ? "으로" : "로");
  }
  if (c === "unknown") return `${word}${withCoda}(${withoutCoda})`;
  return word + (c === "none" ? withoutCoda : withCoda);
}
