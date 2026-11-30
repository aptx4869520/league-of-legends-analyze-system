import { describe, expect, it } from "vitest";
import {
  backupKey,
  backupsToPrune,
  bucketFromEnv,
  latestBackupKey,
  mergeCutouts,
  storageArgs,
  type CutoutIndex,
} from "./cloud-sync";
import { CRON_JOBS, renderUnits, unitsToEnable } from "./systemd-units";

describe("備份檔命名與挑選", () => {
  it("key 用 UTC 時間，字串排序就是時間排序", () => {
    expect(backupKey(new Date("2026-11-30T04:30:05.123Z"))).toBe(
      "db/app-20261130-043005Z.sqlite.gz",
    );
  });

  it("挑最新一份，忽略命名不符的檔案", () => {
    expect(
      latestBackupKey([
        "db/app-20261129-043000Z.sqlite.gz",
        "db/app-20261130-043000Z.sqlite.gz",
        "db/other.txt",
        "db/app-20261128-043000Z.sqlite.gz",
      ]),
    ).toBe("db/app-20261130-043000Z.sqlite.gz");
    expect(latestBackupKey([])).toBeNull();
  });

  it("本機只留最新幾份", () => {
    const files = [
      "app-20261127-043000Z.sqlite.gz",
      "app-20261130-043000Z.sqlite.gz",
      "app-20261128-043000Z.sqlite.gz",
      "app-20261129-043000Z.sqlite.gz",
      "readme.txt",
    ];
    expect(backupsToPrune(files, 3)).toEqual(["app-20261127-043000Z.sqlite.gz"]);
    expect(backupsToPrune(files.slice(0, 2), 3)).toEqual([]);
  });

  it("桶名稱可寫成 s3:// 網址或結尾斜線", () => {
    expect(
      bucketFromEnv({ LOLAS_S3_BUCKET: " s3://my-bucket/ " } as unknown as NodeJS.ProcessEnv),
    ).toBe("my-bucket");
    expect(bucketFromEnv({} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("storageArgs", () => {
  it("設了 R2 端點與設定檔時加上參數，沒設就是 AWS S3 預設", () => {
    expect(
      storageArgs({
        LOLAS_S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
        LOLAS_S3_PROFILE: "lolas-r2",
      } as unknown as NodeJS.ProcessEnv),
    ).toEqual([
      "--endpoint-url",
      "https://acc.r2.cloudflarestorage.com",
      "--region",
      "auto",
      "--profile",
      "lolas-r2",
    ]);
    expect(storageArgs({} as unknown as NodeJS.ProcessEnv)).toEqual([]);
  });
});

describe("mergeCutouts", () => {
  const host: CutoutIndex = {
    players: { official: "official.png", oldGen: "old.png" },
    generated: ["oldGen"],
    meta: { fetchedAt: "2026-11-01T00:00:00.000Z", source: "lolesports" },
  };
  const now = new Date("2026-11-30T00:00:00Z");

  it("官網版本不覆蓋；本機產生的可更新；新的加入並標記 generated", () => {
    const { index, added, skipped } = mergeCutouts(
      host,
      { official: "x.png", oldGen: "old2.png", fresh: "fresh.png" },
      now,
    );
    expect(skipped).toEqual(["official"]);
    expect(added.sort()).toEqual(["fresh", "oldGen"]);
    expect(index.players).toEqual({
      official: "official.png",
      oldGen: "old2.png",
      fresh: "fresh.png",
    });
    expect(index.generated).toEqual(["fresh", "oldGen"]);
    expect(index.meta).toEqual({ fetchedAt: "2026-11-30T00:00:00.000Z", source: "lolesports" });
  });

  it("沒有變動時不改 fetchedAt（瀏覽器不必重抓圖）", () => {
    const { index, added } = mergeCutouts(host, { oldGen: "old.png" }, now);
    expect(added).toEqual([]);
    expect(index.meta.fetchedAt).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("systemd 單元", () => {
  const units = renderUnits({ root: "/srv/lol-as", user: "ubuntu", binDir: "/usr/bin" });

  it("每個排程工作都有 timer，且都會被啟用；deploy 不啟用", () => {
    for (const job of CRON_JOBS) {
      expect(units[`lol-as-cron-${job.name}.timer`]).toContain(
        `Unit=lol-as-cron@${job.name}.service`,
      );
      expect(unitsToEnable()).toContain(`lol-as-cron-${job.name}.timer`);
    }
    expect(unitsToEnable()).not.toContain("lol-as-deploy.service");
  });

  it("排程只在轉會期月份每小時跑", () => {
    expect(units["lol-as-cron-transfer-news-hourly.timer"]).toContain(
      "OnCalendar=*-01,06,07,11,12-* *:20:00",
    );
  });

  it("正式版與部署用 KillMode=process，next start 在工作結束後繼續執行", () => {
    expect(units["lol-as-prod.service"]).toContain(
      "ExecStart=/usr/bin/npm run deploy:local -- --resume",
    );
    expect(units["lol-as-prod.service"]).toContain("KillMode=process");
    expect(units["lol-as-deploy.service"]).toContain("ExecStart=/usr/bin/npm run deploy:local\n");
    expect(units["lol-as-deploy.service"]).not.toContain("[Install]");
  });

  it("排程腳本存在對應的 scripts/cron/<工作>.sh", async () => {
    const { existsSync } = await import("node:fs");
    for (const job of CRON_JOBS) expect(existsSync(`scripts/cron/${job.name}.sh`)).toBe(true);
  });
});
