import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isInsideProject } from "./client";

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "lolas-db-"));
  dirs.push(d);
  return d;
};

afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe("isInsideProject", () => {
  it("一般檔案在專案內", () => {
    const root = tmp();
    fs.mkdirSync(path.join(root, "data"));
    fs.writeFileSync(path.join(root, "data", "app.sqlite"), "");
    expect(isInsideProject(path.join(root, "data", "app.sqlite"), root)).toBe(true);
  });

  it("指向專案外的連結以實體檔判斷", () => {
    const root = tmp();
    const outside = tmp();
    fs.writeFileSync(path.join(outside, "app.sqlite"), "");
    fs.mkdirSync(path.join(root, "data"));
    fs.symlinkSync(path.join(outside, "app.sqlite"), path.join(root, "data", "app.sqlite"));
    expect(isInsideProject(path.join(root, "data", "app.sqlite"), root)).toBe(false);
  });

  it("還不存在的檔案以路徑判斷", () => {
    const root = tmp();
    expect(isInsideProject(path.join(root, "data", "new.sqlite"), root)).toBe(true);
    expect(isInsideProject(path.join(tmp(), "new.sqlite"), root)).toBe(false);
  });
});
