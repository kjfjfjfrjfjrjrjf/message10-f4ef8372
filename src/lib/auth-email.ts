export function isAuthEmailRateLimited(status: number | undefined, message: string | undefined) {
  return (
    status === 429 ||
    /rate.?limit|too many|security purposes|after\s+\d+\s+seconds/i.test(message ?? "")
  );
}

export function authEmailErrorMessage(status: number | undefined, message: string | undefined) {
  if (isAuthEmailRateLimited(status, message)) {
    return "メールの送信が短時間に集中しています。少し待ってから再送してください。";
  }
  return "メールを送信できませんでした。通信を確認してから再試行してください。";
}
