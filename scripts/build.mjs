import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { constants } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  PROJECT_ROOT,
  acquireVersionLock,
  atomicWrite,
  incrementVersion,
  readVersionFile,
  writeVersionFile,
} from "./version.mjs";

export function parseBuildArgs(args = []) {
  return {
    noBump: args.includes("--no-bump"),
    viteArgs: args.filter((arg) => arg !== "--no-bump"),
  };
}

/** インストール済みViteのNodeエントリだけを利用し、外部ダウンロードは行わない。 */
export function resolveViteEntry(root = PROJECT_ROOT) {
  try {
    const require = createRequire(join(root, "package.json"));
    const packagePath = require.resolve("vite/package.json");
    const metadata = JSON.parse(readFileSync(packagePath, "utf8"));
    const bin = typeof metadata.bin === "string" ? metadata.bin : metadata.bin?.vite;
    if (typeof bin !== "string" || !bin) throw new Error("Viteのbinエントリがありません。");
    const entry = resolve(dirname(packagePath), bin);
    // 起動前にファイルの存在と読み取り権限を確認する。
    readFileSync(entry);
    return entry;
  } catch (error) {
    throw new Error(
      `インストール済みViteを解決できません。先に依存関係をインストールしてください: ${error.message}`,
      { cause: error },
    );
  }
}

function buildError(message, exitCode = 1, cause) {
  return Object.assign(new Error(message, cause ? { cause } : undefined), { exitCode });
}

/** 依存を差し替えられるため、実際のViteなしでもビルド契約をテストできる。 */
export async function runBuild({
  root = PROJECT_ROOT,
  args = [],
  resolveEntry = resolveViteEntry,
  spawnChild = spawn,
  signalSource = process,
} = {}) {
  const { noBump, viteArgs } = parseBuildArgs(args);
  const release = acquireVersionLock(root);
  const filePath = join(root, "version.json");
  const signals = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
  let original;
  let changed = false;
  let successful = false;
  let child;
  let interruptedSignal;
  let killTimer;

  const onSignal = (signal) => {
    interruptedSignal ??= signal;
    if (!child) return;
    try {
      child.kill(signal);
    } catch {
      // 終了済みの子プロセスでも、復元とロック解放を継続する。
    }
    // 子がシグナルを無視しても終了を待ち続けない。終了するまではロックを保持する。
    killTimer ??= setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // closeイベント側で終了処理を行う。
      }
    }, 5000);
    killTimer.unref();
  };
  const handlers = signals.map((signal) => [signal, () => onSignal(signal)]);

  try {
    for (const [signal, handler] of handlers) signalSource.on(signal, handler);
    original = readVersionFile(filePath);
    const version = noBump ? original.version : incrementVersion(original.version);
    if (!noBump) {
      changed = true;
      writeVersionFile(filePath, { ...original.data, version });
    }
    try {
      child = spawnChild(process.execPath, [resolveEntry(root), "build", ...viteArgs], {
        cwd: root,
        stdio: "inherit",
        env: process.env,
      });
      if (!child || typeof child.once !== "function" || typeof child.kill !== "function") {
        throw new Error("有効な子プロセスが返されませんでした。");
      }
    } catch (error) {
      throw buildError(`Viteの起動に失敗しました: ${error.message}`, 1, error);
    }
    const result = await new Promise((complete) => {
      let spawnError;
      child.once("error", (error) => {
        spawnError = error;
      });
      // errorのあともcloseを待ち、ビルドが終了するまで排他を維持する。
      child.once("close", (code, signal) => complete({ code, signal, spawnError }));
      if (interruptedSignal) onSignal(interruptedSignal);
    });
    if (result.spawnError) {
      throw buildError(
        `Viteの起動に失敗しました: ${result.spawnError.message}`,
        1,
        result.spawnError,
      );
    }
    const signal = interruptedSignal || result.signal;
    if (signal) {
      throw buildError(
        `ビルドは${signal}で中断されました。バージョンを元に戻しました。`,
        128 + (constants.signals[signal] ?? 0),
      );
    }
    if (result.code !== 0) {
      throw buildError(
        `Viteのビルドに失敗しました（終了コード: ${result.code}）。バージョンを元に戻しました。`,
        result.code || 1,
      );
    }
    successful = true;
    return { version, bumped: !noBump };
  } finally {
    if (killTimer) clearTimeout(killTimer);
    for (const [signal, handler] of handlers) signalSource.off(signal, handler);
    try {
      if (changed && !successful) atomicWrite(filePath, original.content);
    } finally {
      release();
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  runBuild({ args: process.argv.slice(2) }).then(
    ({ version, bumped }) =>
      console.log(`[build] バージョン ${version}（${bumped ? "パッチ更新済み" : "更新なし"}）`),
    (error) => {
      console.error(`[build] ${error.message}`);
      process.exitCode = error.exitCode || 1;
    },
  );
}
