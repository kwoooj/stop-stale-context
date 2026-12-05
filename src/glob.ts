// 작은 경로 패턴. `dir/`는 그 폴더 아래 전부, 빗금 없는 패턴은 파일 이름, 나머지는 `*`·`**`·`?`를 쓰는 경로 패턴
const cache = new Map<string, RegExp>();

function toRegExp(pattern: string): RegExp {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] as string;
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        const slash = pattern[i + 2] === "/";
        out += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else out += "[^/]*";
    } else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

export function matchGlob(file: string, pattern: string): boolean {
  if (pattern.endsWith("/")) return file.startsWith(pattern) || `${file}/` === pattern;
  const target = pattern.includes("/") ? file : (file.split("/").pop() ?? file);
  let re = cache.get(pattern);
  if (!re) {
    re = toRegExp(pattern);
    cache.set(pattern, re);
  }
  return re.test(target);
}

export const matchAny = (file: string, patterns: readonly string[]) =>
  patterns.some((p) => matchGlob(file, p));
