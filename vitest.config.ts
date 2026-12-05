import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["node_modules/**", "tests/fixtures/**"],
    // 커밋 훅 안에서 테스트가 돌 때 git이 넘긴 레포 고정 환경변수를 떼어, 임시 레포 테스트가 이 레포를 건드리지 않게 한다
    setupFiles: ["tests/setup-git-env.ts"],
    testTimeout: 30_000,
  },
});
