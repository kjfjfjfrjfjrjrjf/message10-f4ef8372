import { randomUUID } from "node:crypto";
import { closeSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PROJECT_ROOT = fileURLToPath(new URL("../", import.meta.url));
export const LOCK_NAME = ".version-build.lock";

/** 先頭ゼロ・プレリリースを含まない、安全な整数3つだけを受け付ける。 */
export function parseVersion(version) {
  if (
    typeof version !== "string" ||
    version !== version.trim() ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)
  ) {
    throw new Error("バージョンは安定版の major.minor.patch 形式で指定してください。");
  }
  const parts = version.split(".").map(Number);
  if (!parts.every(Number.isSafeInteger)) {
    throw new Error("バージョンの各数値は安全な整数の範囲内で指定してください。");
  }
  return parts;
}

export function incrementVersion(version, kind = "patch") {
  const [major, minor, patch] = parseVersion(version);
  let next;
  if (kind === "patch") next = `${major}.${minor}.${patch + 1}`;
  else if (kind === "minor") next = `${major}.${minor + 1}.0`;
  else throw new Error("更新方法は patch または minor を指定してください。");
  parseVersion(next); // 増分後のオーバーフローも拒否する。
  return next;
}

export function readVersionFile(filePath) {
  let content;
  try {
    content = readFileSync(filePath, "utf8");
  } catch (error) {
    throw new Error(`version.json を読み込めません: ${error.message}`, { cause: error });
  }
  let data;
  try {
    data = JSON.parse(content);
  } catch (error) {
    throw new Error("version.json が有効なJSONではありません。", { cause: error });
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("version.json は version フィールドを持つJSONオブジェクトにしてください。");
  }
  parseVersion(data.version);
  return { data, content, version: data.version };
}

/** 同じディレクトリの一時ファイルからrenameし、途中のJSONを公開しない。 */
export function atomicWrite(filePath, content) {
  const temporary = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, content, { encoding: "utf8", flag: "wx" });
    renameSync(temporary, filePath);
  } finally {
    try {
      unlinkSync(temporary);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

export function writeVersionFile(filePath, data) {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("version.json に書き込む値はJSONオブジェクトにしてください。");
  }
  parseVersion(data.version);
  atomicWrite(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

/** ビルドと手動更新で共有する排他ロック。既存ロックは勝手に削除しない。 */
export function acquireVersionLock(root = PROJECT_ROOT) {
  const lockPath = join(root, LOCK_NAME);
  let descriptor;
  try {
    descriptor = openSync(lockPath, "wx");
  } catch (error) {
    if (error.code === "EEXIST") {
      throw new Error(
        `別のビルドまたはバージョン更新が実行中です（${LOCK_NAME}）。完了後に再実行してください。`,
      );
    }
    throw new Error(`バージョン更新のロックを取得できません: ${error.message}`, { cause: error });
  }
  try {
    writeFileSync(descriptor, `${process.pid}\n`);
  } catch (error) {
    closeSync(descriptor);
    unlinkSync(lockPath);
    throw error;
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      closeSync(descriptor);
    } finally {
      unlinkSync(lockPath);
    }
  };
}

/** 引数なしで確認、patch / minor で明示的に更新する。 */
export function runVersionCLI(args = [], { root = PROJECT_ROOT, output = console.log } = {}) {
  if (args.length === 1 && args[0] === "--help") {
    output(
      "使い方: node scripts/version.mjs [patch|minor]\n引数なし: 現在のバージョンを表示。patch: パッチ更新。minor: マイナー更新（パッチは0）。",
    );
    return;
  }
  if (args.length > 1 || (args.length === 1 && !["patch", "minor"].includes(args[0]))) {
    throw new Error("使い方: node scripts/version.mjs [patch|minor]");
  }
  const filePath = join(root, "version.json");
  if (args.length === 0) {
    const { version } = readVersionFile(filePath);
    output(version);
    return version;
  }
  const release = acquireVersionLock(root);
  try {
    const { data, version } = readVersionFile(filePath);
    const next = incrementVersion(version, args[0]);
    writeVersionFile(filePath, { ...data, version: next });
    output(next);
    return next;
  } finally {
    release();
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    runVersionCLI(process.argv.slice(2));
  } catch (error) {
    console.error(`[version] ${error.message}`);
    process.exitCode = 1;
  }
}
