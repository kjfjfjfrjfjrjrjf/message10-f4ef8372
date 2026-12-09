import { describe, expect, it, vi } from "vitest";
import { createRealtimeReconnectHandler } from "@/lib/realtime-recovery";

describe("Realtime recovery", () => {
  it("resynchronizes only after a previously established subscription reconnects", () => {
    const onReconnect = vi.fn();
    const handleStatus = createRealtimeReconnectHandler(onReconnect);

    handleStatus("CHANNEL_ERROR");
    handleStatus("SUBSCRIBED");
    expect(onReconnect).not.toHaveBeenCalled();

    handleStatus("CLOSED");
    handleStatus("SUBSCRIBED");
    handleStatus("SUBSCRIBED");
    expect(onReconnect).toHaveBeenCalledTimes(2);
  });
});
