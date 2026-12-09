import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const TEST_EMAIL_DOMAIN = "example.invalid";
const PERMISSION_TO_CREATE = "PUSH_TEST_CONFIRM_TEMP_ACCOUNTS";
const PRODUCTION_PERMISSION = "PUSH_TEST_ALLOW_PRODUCTION";
const POLL_INTERVAL_MS = 500;
const DEFAULT_TIMEOUT_MS = 30_000;

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value)
    throw new Error(`環境変数 ${name} が必要です。値は画面やログに表示しないでください。`);
  return value;
}

function assertSafeTarget(appUrl) {
  const parsedAppUrl = new URL(appUrl);
  if (parsedAppUrl.protocol !== "https:" && parsedAppUrl.hostname !== "localhost") {
    throw new Error("Push通知の検証にはHTTPSのURLが必要です。");
  }
  if (process.env[PERMISSION_TO_CREATE] !== "YES") {
    throw new Error(
      `一時アカウントとテストメッセージを作成します。実行を許可する場合だけ ${PERMISSION_TO_CREATE}=YES を設定してください。`,
    );
  }

  const appHost = new URL(appUrl).hostname.toLowerCase();
  const isHostedLovable = appHost === "lovable.app" || appHost.endsWith(".lovable.app");
  if (isHostedLovable && process.env[PRODUCTION_PERMISSION] !== "YES") {
    throw new Error(
      `対象は公開Lovableサイト (${appHost}) です。本番での一時アカウント作成を承知した場合だけ ${PRODUCTION_PERMISSION}=YES を設定してください。`,
    );
  }
}

function throwIfError(error, action) {
  if (error) throw new Error(`${action}: ${error.message}`);
}

async function waitUntil(read, predicate, description, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const endAt = Date.now() + timeoutMs;
  let lastValue;
  while (Date.now() < endAt) {
    lastValue = await read();
    if (predicate(lastValue)) return lastValue;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`${description} を${timeoutMs / 1000}秒以内に確認できませんでした。`);
}

async function signIn(page, appUrl, user) {
  await page.goto(new URL("/auth", appUrl).href, { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').fill(user.email);
  await page.locator('input[type="password"]').fill(user.password);
  await page.getByRole("button", { name: "ログイン", exact: true }).last().click();
  await page.waitForURL((url) => url.pathname !== "/auth", { timeout: DEFAULT_TIMEOUT_MS });
}

async function enableReceiverPush(page, appUrl, admin, receiverId) {
  const allowButton = page.getByRole("button", { name: "通知を許可する", exact: true });
  try {
    await allowButton.waitFor({ state: "visible", timeout: 5_000 });
    await allowButton.click();
  } catch {
    // The prompt is intentionally optional; use the settings switch if it was dismissed earlier.
  }

  await page.goto(new URL("/settings", appUrl).href, { waitUntil: "domcontentloaded" });
  const pushSwitch = page.getByRole("switch", {
    name: "サイトを閉じていても通知する",
  });
  await pushSwitch.waitFor({ state: "visible", timeout: DEFAULT_TIMEOUT_MS });
  if ((await pushSwitch.getAttribute("aria-checked")) !== "true") await pushSwitch.click();

  await waitUntil(
    async () => {
      const { data, error } = await admin
        .from("push_subscriptions")
        .select("id")
        .eq("user_id", receiverId)
        .limit(1);
      throwIfError(error, "通知登録の確認に失敗しました");
      return data?.length ?? 0;
    },
    (count) => count > 0,
    "受信アカウントのPush登録",
  );
}

async function verifyBrowserNotification(page, appUrl, expectedBody) {
  await page.goto(new URL("/auth", appUrl).href, { waitUntil: "domcontentloaded" });
  return waitUntil(
    async () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration("/push-sw.js");
        if (!registration) return [];
        const notifications = await registration.getNotifications();
        return notifications.map(({ title, body, tag }) => ({ title, body, tag }));
      }),
    (notifications) => notifications.some((item) => item.body === expectedBody),
    "受信ブラウザー上のテスト通知",
    45_000,
  );
}

async function cleanup(admin, createdUsers, testMessageIds) {
  const ids = createdUsers.map((user) => user.id).filter(Boolean);
  if (!ids.length) return;
  const idFilter = ids.join(",");
  const failures = [];
  const attempt = async (action, operation) => {
    try {
      const result = await operation();
      throwIfError(result?.error, action);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  };

  let messageIds = [...new Set(testMessageIds)];
  const { data: foundMessages, error: messageReadError } = await admin
    .from("messages")
    .select("id")
    .or(`sender_id.in.(${idFilter}),receiver_id.in.(${idFilter})`);
  if (messageReadError) failures.push(`テストメッセージ一覧の確認: ${messageReadError.message}`);
  messageIds = [...new Set([...messageIds, ...(foundMessages ?? []).map((message) => message.id)])];

  if (messageIds.length) {
    await attempt("通知送信記録の削除", () =>
      admin
        .from("push_sent")
        .delete()
        .in(
          "key",
          messageIds.map((id) => `msg-${id}`),
        ),
    );
  }
  await attempt("テストメッセージの削除", () =>
    admin.from("messages").delete().or(`sender_id.in.(${idFilter}),receiver_id.in.(${idFilter})`),
  );
  await attempt("テストフレンド関係の削除", () =>
    admin
      .from("friend_requests")
      .delete()
      .or(`sender_id.in.(${idFilter}),receiver_id.in.(${idFilter})`),
  );
  await attempt("テスト通知購読の削除", () =>
    admin.from("push_subscriptions").delete().in("user_id", ids),
  );

  for (const user of createdUsers) {
    if (!user.id) continue;
    await attempt(`一時アカウント ${user.id} の削除`, () => admin.auth.admin.deleteUser(user.id));
  }

  if (failures.length) {
    throw new Error(
      `一部のクリーンアップに失敗しました:\n${failures.map((e) => `- ${e}`).join("\n")}`,
    );
  }
}

async function main() {
  const appUrl = new URL(requireEnv("PUSH_TEST_APP_URL")).origin;
  assertSafeTarget(appUrl);
  const supabaseUrl = requireEnv("SUPABASE_URL");
  const publishableKey = requireEnv("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (publishableKey === serviceRoleKey)
    throw new Error("公開キーとサービスロールキーが同じです。");

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const createdUsers = [];
  const testMessageIds = [];
  let browser;
  let receiverContext;
  let senderContext;
  let testError;

  try {
    browser = await chromium.launch({ headless: true });
    const runId = `${Date.now()}-${randomBytes(4).toString("hex")}`;
    const testMessage = `自動プッシュ通知テスト ${runId}`;
    const makeTemporaryUser = async (role) => {
      const email = `push-${role}-${randomUUID()}@${TEST_EMAIL_DOMAIN}`;
      const password = randomBytes(32).toString("base64url");
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: `通知テスト${role === "sender" ? "送信" : "受信"}` },
      });
      throwIfError(error, `一時${role}アカウントの作成`);
      if (!data.user) throw new Error(`一時${role}アカウントが作成されませんでした。`);
      const user = { id: data.user.id, email, password };
      createdUsers.push(user);
      return user;
    };

    const sender = await makeTemporaryUser("sender");
    const receiver = await makeTemporaryUser("receiver");
    const [
      { data: senderProfile, error: senderProfileError },
      { data: receiverProfile, error: receiverProfileError },
    ] = await Promise.all([
      admin.from("profiles").select("id").eq("id", sender.id).maybeSingle(),
      admin.from("profiles").select("id").eq("id", receiver.id).maybeSingle(),
    ]);
    throwIfError(senderProfileError, "送信プロフィールの確認");
    throwIfError(receiverProfileError, "受信プロフィールの確認");
    if (!senderProfile || !receiverProfile) {
      throw new Error(
        "新規テストアカウントのプロフィールを確認できません。DBトリガーの状態を確認してください。",
      );
    }

    const { error: friendshipError } = await admin.from("friend_requests").insert({
      sender_id: sender.id,
      receiver_id: receiver.id,
      status: "accepted",
    });
    throwIfError(friendshipError, "テスト用フレンド関係の作成");

    receiverContext = await browser.newContext();
    await receiverContext.grantPermissions(["notifications"], { origin: appUrl });
    const receiverPage = await receiverContext.newPage();
    await signIn(receiverPage, appUrl, receiver);
    await enableReceiverPush(receiverPage, appUrl, admin, receiver.id);
    await receiverPage.close();

    senderContext = await browser.newContext();
    const senderPage = await senderContext.newPage();
    await signIn(senderPage, appUrl, sender);
    await senderPage.goto(new URL(`/chats?with=${receiver.id}`, appUrl).href, {
      waitUntil: "domcontentloaded",
    });
    const editor = senderPage.getByRole("textbox", { name: "メッセージ", exact: true });
    await editor.waitFor({ state: "visible", timeout: DEFAULT_TIMEOUT_MS });
    await editor.fill(testMessage);
    await senderPage.getByRole("button", { name: "送信", exact: true }).click();

    const storedMessage = await waitUntil(
      async () => {
        const { data, error } = await admin
          .from("messages")
          .select("id")
          .eq("sender_id", sender.id)
          .eq("receiver_id", receiver.id)
          .eq("body", testMessage)
          .maybeSingle();
        throwIfError(error, "テストメッセージの保存確認");
        return data;
      },
      Boolean,
      "テストメッセージの保存",
    );
    testMessageIds.push(storedMessage.id);
    await senderContext.close();
    senderContext = undefined;

    const checkPage = await receiverContext.newPage();
    const notifications = await verifyBrowserNotification(checkPage, appUrl, testMessage);
    const delivered = notifications.find((item) => item.body === testMessage);
    console.log("成功: 送信アプリからメッセージを送り、受信ブラウザーでPush通知を確認しました。");
    console.log(`通知タイトル: ${delivered.title}`);
    console.log(`通知本文: ${delivered.body}`);
  } catch (error) {
    testError = error;
  } finally {
    await Promise.allSettled([senderContext?.close(), receiverContext?.close()]);
    await Promise.allSettled([browser?.close()]);
    try {
      await cleanup(admin, createdUsers, testMessageIds);
      if (createdUsers.length)
        console.log("テストアカウント・メッセージ・通知購読を削除しました。");
    } catch (error) {
      testError = new Error(
        `${testError instanceof Error ? `${testError.message}\n` : ""}${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (testError) {
    throw new Error(
      `${testError instanceof Error ? testError.message : String(testError)}\n` +
        "失敗時はLovable側の VAPID_PRIVATE_JWK、アプリのSUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY、ブラウザーの通知許可も確認してください。",
    );
  }
}

main().catch((error) => {
  console.error(`[push smoke test] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
