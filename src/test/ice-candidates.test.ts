import { describe, expect, it, vi } from "vitest";
import {
  isIceCandidateInit,
  MAX_PENDING_ICE_CANDIDATES,
  PendingIceCandidates,
} from "@/lib/ice-candidates";

describe("PendingIceCandidates", () => {
  it("queues candidates before remote SDP and applies them in arrival order after SDP", async () => {
    const first = { candidate: "candidate:first" } as RTCIceCandidateInit;
    const second = { candidate: "candidate:second" } as RTCIceCandidateInit;
    const connection = {
      remoteDescription: null as RTCSessionDescription | null,
      addIceCandidate: vi.fn().mockResolvedValue(undefined),
    };
    const buffer = new PendingIceCandidates();

    expect(await buffer.addOrQueue(connection, first)).toBe("queued");
    expect(await buffer.addOrQueue(connection, second)).toBe("queued");
    expect(connection.addIceCandidate).not.toHaveBeenCalled();
    expect(buffer.size).toBe(2);

    connection.remoteDescription = { type: "offer", sdp: "v=0" } as RTCSessionDescription;
    expect(await buffer.flush(connection)).toEqual({ added: 2, dropped: 0 });
    expect(connection.addIceCandidate.mock.calls.map(([candidate]) => candidate)).toEqual([
      first,
      second,
    ]);
    expect(buffer.size).toBe(0);
  });

  it("queues a new-generation candidate until the matching restart SDP is installed", async () => {
    const candidate = {
      candidate: "candidate:1 1 udp 1 192.0.2.1 5000 typ host ufrag new",
      usernameFragment: "new",
    } as RTCIceCandidateInit;
    const connection = {
      remoteDescription: {
        type: "offer",
        sdp: "v=0\r\na=ice-ufrag:old\r\n",
      } as RTCSessionDescription | null,
      addIceCandidate: vi.fn().mockResolvedValue(undefined),
    };
    const buffer = new PendingIceCandidates();

    expect(await buffer.addOrQueue(connection, candidate)).toBe("queued");
    expect(connection.addIceCandidate).not.toHaveBeenCalled();

    connection.remoteDescription = {
      type: "offer",
      sdp: "v=0\r\na=ice-ufrag:new\r\n",
    } as RTCSessionDescription;
    expect(await buffer.flush(connection)).toEqual({ added: 1, dropped: 0 });
    expect(connection.addIceCandidate).toHaveBeenCalledWith(candidate);
  });

  it("continues flushing after a stale candidate is rejected", async () => {
    const stale = { candidate: "candidate:stale" } as RTCIceCandidateInit;
    const fresh = { candidate: "candidate:fresh" } as RTCIceCandidateInit;
    const connection = {
      remoteDescription: null as RTCSessionDescription | null,
      addIceCandidate: vi
        .fn()
        .mockRejectedValueOnce(new Error("stale candidate"))
        .mockResolvedValueOnce(undefined),
    };
    const buffer = new PendingIceCandidates();
    await buffer.addOrQueue(connection, stale);
    await buffer.addOrQueue(connection, fresh);
    connection.remoteDescription = { type: "offer", sdp: "v=0" } as RTCSessionDescription;

    expect(await buffer.flush(connection)).toEqual({ added: 1, dropped: 1 });
    expect(connection.addIceCandidate).toHaveBeenCalledTimes(2);
  });

  it("bounds queued candidates and keeps the newest candidates", async () => {
    const connection = {
      remoteDescription: null as RTCSessionDescription | null,
      addIceCandidate: vi.fn().mockResolvedValue(undefined),
    };
    const buffer = new PendingIceCandidates();
    for (let index = 0; index <= MAX_PENDING_ICE_CANDIDATES; index += 1) {
      await buffer.addOrQueue(connection, { candidate: `candidate:${index}` });
    }

    expect(buffer.size).toBe(MAX_PENDING_ICE_CANDIDATES);
    connection.remoteDescription = { type: "offer", sdp: "v=0" } as RTCSessionDescription;
    await buffer.flush(connection);
    const candidates = connection.addIceCandidate.mock.calls.map(([candidate]) => candidate);
    expect(candidates).toHaveLength(MAX_PENDING_ICE_CANDIDATES);
    expect(candidates[0]).toEqual({ candidate: "candidate:1" });
    expect(candidates.at(-1)).toEqual({ candidate: `candidate:${MAX_PENDING_ICE_CANDIDATES}` });
  });

  it("recognizes valid serialized ICE candidates only", () => {
    expect(isIceCandidateInit({ candidate: "candidate:1", sdpMid: "0" })).toBe(true);
    expect(isIceCandidateInit({ candidate: 1 })).toBe(false);
    expect(isIceCandidateInit(null)).toBe(false);
  });
});
