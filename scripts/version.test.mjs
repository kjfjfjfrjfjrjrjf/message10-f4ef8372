import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseBuildArgs, resolveViteEntry, runBuild } from "./build.mjs";
import {
  LOCK_NAME,
  acquireVersionLock,
  atomicWrite,
  incrementVersion,
  parseVersion,
  readVersionFile,
  runVersionCLI,
  writeVersionFile,
} from "./version.mjs";

function fixture(t, content = '{ "version": "2.2.22", "extra": { "keep": true } }\n') {
  const root = mkdtempSync(join(tmpdir(), "soratalk-version-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const filePath = join(root, "version.json");
  if (content !== null) writeFileSync(filePath, content);
  return { root, filePath, content };
}

function assertClean(root) {
  assert.equal(existsSync(join(root, LOCK_NAME)), false, "ロックを解放している");
  assert.equal(
    readdirSync(root).some((name) => name.endsWith(".tmp")),
    false,
    "一時ファイルを残さない",
  );
}

function fakeChild() {
  const child = new EventEmitter();
  child.killedWith = [];
  child.kill = (signal) => {
    child.killedWith.push(signal);
    return true;
  };
  return child;
}

function childScript(root, ending = "") {
  const entry = join(root, "fake-vite.mjs");
  writeFileSync(
    entry,
    `
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const data = JSON.parse(readFileSync('version.json', 'utf8'));
writeFileSync('observed.json', JSON.stringify({
  data,
  args: process.argv.slice(2),
  locked: existsSync('${LOCK_NAME}'),
}));
${ending}
`,
  );
  return entry;
}

function options(root, entry, overrides = {}) {
  return { root, resolveEntry: () => entry, signalSource: new EventEmitter(), ...overrides };
}

test("パッチは一度増分し、マイナー更新はパッチを0に戻す", () => {
  assert.deepEqual(parseVersion("0.0.0"), [0, 0, 0]);
  assert.equal(incrementVersion("2.2.22"), "2.2.23");
  assert.equal(incrementVersion("2.2.22", "minor"), "2.3.0");
  assert.equal(incrementVersion("2.2.999", "minor"), "2.3.0");
  assert.deepEqual(parseVersion(`${Number.MAX_SAFE_INTEGER}.0.0`), [Number.MAX_SAFE_INTEGER, 0, 0]);
});

test("不正な形式・先頭ゼロ・安全な整数の超過を拒否する", () => {
  const invalid = [
    undefined,
    null,
    123,
    "",
    "1.2",
    "1.2.3.4",
    "v1.2.3",
    "-1.2.3",
    "+1.2.3",
    "01.2.3",
    "1.02.3",
    "1.2.03",
    "1.2.3-beta",
    "1.2.3+meta",
    " 1.2.3",
    "1.2.3 ",
    "1.2.3\n",
    "1.2.3\r\n",
    "9007199254740992.0.0",
  ];
  for (const version of invalid) assert.throws(() => parseVersion(version), Error, String(version));
  assert.throws(() => incrementVersion(`1.0.${Number.MAX_SAFE_INTEGER}`), /安全な整数/);
  assert.throws(() => incrementVersion(`1.${Number.MAX_SAFE_INTEGER}.0`, "minor"), /安全な整数/);
  assert.throws(() => incrementVersion("1.2.3", "major"), /patch または minor/);
});

test("バージョンの欠落・不正JSON・不正なJSON型を拒否する", (t) => {
  const { root, filePath } = fixture(t, null);
  assert.throws(() => readVersionFile(filePath), /読み込めません/);
  for (const content of [
    "{",
    "{}",
    "null",
    "[]",
    '"1.2.3"',
    '{"version":123}',
    '{"version":"1.2"}',
  ]) {
    writeFileSync(filePath, content);
    assert.throws(() => readVersionFile(filePath));
  }
  assertClean(root);
});

test("JSONの原子的更新は他のフィールドを保持し、一時ファイルを片付ける", (t) => {
  const { root, filePath, content } = fixture(t);
  const snapshot = readVersionFile(filePath);
  writeVersionFile(filePath, { ...snapshot.data, version: "2.2.23" });
  assert.deepEqual(readVersionFile(filePath).data, { version: "2.2.23", extra: { keep: true } });
  assert.ok(readFileSync(filePath, "utf8").endsWith("\n"));
  atomicWrite(filePath, content);
  assert.equal(readFileSync(filePath, "utf8"), content);
  assert.throws(() => writeVersionFile(filePath, { version: "bad" }));
  assert.equal(readFileSync(filePath, "utf8"), content);
  const directoryTarget = join(root, "directory");
  mkdirSync(directoryTarget);
  assert.throws(() => atomicWrite(directoryTarget, "{}\n"));
  assertClean(root);
});

test("排他ロックは競合を即座に拒否し、解放後は再取得できる", (t) => {
  const { root } = fixture(t);
  const release = acquireVersionLock(root);
  try {
    assert.equal(readFileSync(join(root, LOCK_NAME), "utf8"), `${process.pid}\n`);
    assert.throws(() => acquireVersionLock(root), /別のビルドまたはバージョン更新/);
    assert.equal(existsSync(join(root, LOCK_NAME)), true);
  } finally {
    release();
  }
  release(); // 解放は冪等。
  acquireVersionLock(root)();
  assertClean(root);
});

test("CLIは確認のみと明示的なpatch/minor更新を提供する", (t) => {
  const { root, filePath, content } = fixture(t);
  const printed = [];
  const cliOptions = { root, output: (value) => printed.push(value) };
  assert.equal(runVersionCLI([], cliOptions), "2.2.22");
  assert.equal(readFileSync(filePath, "utf8"), content);
  assert.equal(runVersionCLI(["patch"], cliOptions), "2.2.23");
  assert.equal(runVersionCLI(["minor"], cliOptions), "2.3.0");
  assert.deepEqual(readVersionFile(filePath).data.extra, { keep: true });
  assert.deepEqual(printed, ["2.2.22", "2.2.23", "2.3.0"]);
  assert.throws(() => runVersionCLI(["major"], cliOptions), /使い方/);
  assert.throws(() => runVersionCLI(["patch", "minor"], cliOptions), /使い方/);
  runVersionCLI(["--help"], cliOptions);
  assert.match(printed.at(-1), /使い方/);
  assertClean(root);
});

test("CLIの不正バージョン・オーバーフローでもロックを解放する", (t) => {
  const { root, filePath } = fixture(t, "{}\n");
  assert.throws(() => runVersionCLI(["patch"], { root, output: () => {} }));
  assertClean(root);
  writeFileSync(filePath, `{"version":"1.0.${Number.MAX_SAFE_INTEGER}"}\n`);
  const original = readFileSync(filePath, "utf8");
  assert.throws(() => runVersionCLI(["patch"], { root, output: () => {} }), /安全な整数/);
  assert.equal(readFileSync(filePath, "utf8"), original);
  assertClean(root);
});

test("ビルド引数は--no-bumpだけ取り除き、Vite引数を維持する", () => {
  assert.deepEqual(parseBuildArgs(), { noBump: false, viteArgs: [] });
  assert.deepEqual(parseBuildArgs(["--mode", "development", "--no-bump"]), {
    noBump: true,
    viteArgs: ["--mode", "development"],
  });
});

test("ラッパーは子の起動前に一度だけパッチ更新し、開発モードを渡す", async (t) => {
  const { root, filePath } = fixture(t);
  const entry = childScript(root);
  let launches = 0;
  const signalSource = new EventEmitter();
  const result = await runBuild(
    options(root, entry, {
      args: ["--mode", "development"],
      signalSource,
      spawnChild(command, args, settings) {
        launches += 1;
        assert.equal(command, process.execPath);
        assert.equal(settings.cwd, root);
        assert.equal(settings.stdio, "inherit");
        return spawn(command, args, settings);
      },
    }),
  );
  assert.deepEqual(result, { version: "2.2.23", bumped: true });
  assert.equal(launches, 1);
  assert.deepEqual(readVersionFile(filePath).data, { version: "2.2.23", extra: { keep: true } });
  const observed = JSON.parse(readFileSync(join(root, "observed.json"), "utf8"));
  assert.equal(observed.data.version, "2.2.23");
  assert.equal(observed.locked, true);
  assert.deepEqual(observed.args, ["build", "--mode", "development"]);
  assert.deepEqual(signalSource.eventNames(), []);
  assertClean(root);
});

test("--no-bumpはビルドを実行し、バージョンJSONを一切変更しない", async (t) => {
  const { root, filePath, content } = fixture(t);
  const result = await runBuild(
    options(root, childScript(root), {
      args: ["--no-bump", "--mode", "development"],
    }),
  );
  assert.deepEqual(result, { version: "2.2.22", bumped: false });
  assert.equal(readFileSync(filePath, "utf8"), content);
  const observed = JSON.parse(readFileSync(join(root, "observed.json"), "utf8"));
  assert.deepEqual(observed.args, ["build", "--mode", "development"]);
  assert.equal(observed.locked, true);
  assertClean(root);
});

test("ビルド終了までロックを保持し、別ビルド・手動更新を即座に拒否する", async (t) => {
  const { root, filePath } = fixture(t);
  const child = fakeChild();
  let launches = 0;
  const config = options(root, "unused.mjs", {
    spawnChild: () => {
      launches += 1;
      return child;
    },
  });
  const pending = runBuild(config);
  try {
    assert.equal(existsSync(join(root, LOCK_NAME)), true);
    assert.equal(readVersionFile(filePath).version, "2.2.23");
    await assert.rejects(runBuild(config), /別のビルドまたはバージョン更新/);
    assert.throws(() => runVersionCLI(["minor"], { root }), /別のビルドまたはバージョン更新/);
    assert.equal(launches, 1);
    assert.equal(readVersionFile(filePath).version, "2.2.23");
  } finally {
    child.emit("close", 0, null);
    await pending;
  }
  assertClean(root);
});

test("失敗する子プロセスでは元のJSON全体を復元し、終了コードを保持する", async (t) => {
  const { root, filePath, content } = fixture(t);
  await assert.rejects(runBuild(options(root, childScript(root, "process.exit(7);"))), (error) => {
    assert.match(error.message, /ビルドに失敗/);
    assert.equal(error.exitCode, 7);
    return true;
  });
  assert.equal(
    JSON.parse(readFileSync(join(root, "observed.json"), "utf8")).data.version,
    "2.2.23",
  );
  assert.equal(readFileSync(filePath, "utf8"), content);
  assertClean(root);
});

test("--no-bumpで子が失敗しても元のJSONを保ち、ロックを解放する", async (t) => {
  const { root, filePath, content } = fixture(t);
  await assert.rejects(
    runBuild(
      options(root, childScript(root, "process.exit(3);"), {
        args: ["--no-bump"],
      }),
    ),
    /ビルドに失敗/,
  );
  assert.equal(readFileSync(filePath, "utf8"), content);
  assertClean(root);
});

test("Vite解決失敗・同期spawn例外・無効なspawn戻り値を復元する", async (t) => {
  const { root, filePath, content } = fixture(t);
  const failingOptions = [
    {
      resolveEntry: () => {
        throw new Error("Viteがありません");
      },
    },
    {
      spawnChild: () => {
        throw new TypeError("不正なspawn");
      },
    },
    { spawnChild: () => undefined },
  ];
  for (const override of failingOptions) {
    await assert.rejects(runBuild(options(root, "unused.mjs", override)), /Viteの起動に失敗/);
    assert.equal(readFileSync(filePath, "utf8"), content);
    assertClean(root);
  }
});

test("非同期spawnエラーでも元に戻してロックを解放する", async (t) => {
  const { root, filePath, content } = fixture(t);
  await assert.rejects(
    runBuild(
      options(root, "unused.mjs", {
        spawnChild: () => spawn(join(root, "missing-node"), [], { cwd: root, stdio: "ignore" }),
      }),
    ),
    /Viteの起動に失敗/,
  );
  assert.equal(readFileSync(filePath, "utf8"), content);
  assertClean(root);
});

test("欠落・不正・オーバーフローは起動前に拒否し、--no-bumpでも検証する", async (t) => {
  const { root, filePath } = fixture(t, null);
  let launches = 0;
  const config = options(root, "unused.mjs", {
    spawnChild: () => {
      launches += 1;
      throw new Error("起動してはいけない");
    },
  });
  await assert.rejects(runBuild(config), /読み込めません/);
  assertClean(root);
  for (const content of ["{}\n", '{"version":"1.2.3-beta"}\n', "{"]) {
    writeFileSync(filePath, content);
    for (const args of [[], ["--no-bump"]]) {
      await assert.rejects(runBuild({ ...config, args }));
      assert.equal(readFileSync(filePath, "utf8"), content);
      assertClean(root);
    }
  }
  writeFileSync(filePath, `{"version":"1.0.${Number.MAX_SAFE_INTEGER}"}\n`);
  await assert.rejects(runBuild(config), /安全な整数/);
  assert.equal(launches, 0);
  assertClean(root);
});

test("終了シグナルを子に転送し、子の終了後に復元・ロック解放する", async (t) => {
  const { root, filePath, content } = fixture(t);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"]) {
    const child = fakeChild();
    const signalSource = new EventEmitter();
    const pending = runBuild(
      options(root, "unused.mjs", { signalSource, spawnChild: () => child }),
    );
    const rejection = assert.rejects(pending, (error) => {
      assert.match(error.message, new RegExp(signal));
      assert.ok(error.exitCode > 128);
      return true;
    });
    signalSource.emit(signal);
    assert.deepEqual(child.killedWith, [signal]);
    assert.equal(existsSync(join(root, LOCK_NAME)), true);
    child.emit("close", null, signal);
    await rejection;
    assert.equal(readFileSync(filePath, "utf8"), content);
    assert.deepEqual(signalSource.eventNames(), []);
    assertClean(root);
  }
});

test("子自身がシグナル終了してもバージョンを元に戻す", async (t) => {
  const { root, filePath, content } = fixture(t);
  await assert.rejects(
    runBuild(options(root, childScript(root, "process.kill(process.pid, 'SIGTERM');"))),
    /SIGTERM/,
  );
  assert.equal(readFileSync(filePath, "utf8"), content);
  assertClean(root);
});

test("インストール済みViteのpackage.jsonからNodeエントリを解決する", async (t) => {
  const { root } = fixture(t);
  await assert.rejects(
    runBuild({ root, signalSource: new EventEmitter() }),
    /インストール済みVite/,
  );
  assert.equal(readVersionFile(join(root, "version.json")).version, "2.2.22");
  assertClean(root);
  const packageRoot = join(root, "node_modules", "vite");
  mkdirSync(join(packageRoot, "bin"), { recursive: true });
  const packagePath = join(packageRoot, "package.json");
  const entry = join(packageRoot, "bin", "vite.mjs");
  writeFileSync(entry, "process.exit(0);\n");
  const metadata = {
    name: "vite",
    exports: { "./package.json": "./package.json" },
    bin: { vite: "bin/vite.mjs" },
  };
  writeFileSync(packagePath, JSON.stringify(metadata));
  assert.equal(resolveViteEntry(root), entry);
  assert.deepEqual(await runBuild({ root, signalSource: new EventEmitter() }), {
    version: "2.2.23",
    bumped: true,
  });
  assertClean(root);
  writeFileSync(packagePath, JSON.stringify({ ...metadata, bin: "bin/vite.mjs" }));
  assert.equal(resolveViteEntry(root), entry);
  writeFileSync(packagePath, JSON.stringify({ ...metadata, bin: {} }));
  assert.throws(() => resolveViteEntry(root), /binエントリ/);
  writeFileSync(packagePath, JSON.stringify({ ...metadata, bin: "bin/missing.mjs" }));
  assert.throws(() => resolveViteEntry(root), /インストール済みVite/);
});
