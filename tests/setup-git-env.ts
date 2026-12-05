// 커밋 훅 안에서 테스트가 돌면 git이 GIT_DIR·GIT_INDEX_FILE 같은 환경변수를 넘긴다.
// 그대로 두면 임시 레포에 하려던 git 명령이 훅을 부른 이 레포에 실행된다. 모든 테스트보다 먼저 떼어 낸다.
import { LOCAL_GIT_ENV } from "../src/git.js";

for (const name of LOCAL_GIT_ENV) delete process.env[name];
