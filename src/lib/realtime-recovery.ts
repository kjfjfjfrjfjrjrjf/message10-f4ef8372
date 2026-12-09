export function createRealtimeReconnectHandler(onReconnect: () => void) {
  let connectedOnce = false;
  return (status: string) => {
    if (status !== "SUBSCRIBED") return;
    if (connectedOnce) onReconnect();
    connectedOnce = true;
  };
}
