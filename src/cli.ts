// 명령 줄 입구. 첫 판 명령: check, baseline, report --todo, explain, init
export const VERSION = "0.1.0";

export async function main(argv: string[], _cwd: string): Promise<number> {
  if (argv[0] === "--version") {
    console.log(VERSION);
    return 0;
  }
  return 0;
}
