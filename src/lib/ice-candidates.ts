export const MAX_PENDING_ICE_CANDIDATES = 128;

type IceCandidateConnection = Pick<RTCPeerConnection, "remoteDescription" | "addIceCandidate">;

/** Buffers trickled ICE candidates until the matching remote SDP is installed. */
export class PendingIceCandidates {
  private pending: RTCIceCandidateInit[] = [];

  async addOrQueue(
    connection: IceCandidateConnection,
    candidate: RTCIceCandidateInit,
  ): Promise<"queued" | "added"> {
    const candidateUfrag =
      candidate.usernameFragment ?? /(?:^|\s)ufrag\s+(\S+)/.exec(candidate.candidate ?? "")?.[1];
    const remoteSdp = connection.remoteDescription?.sdp;
    const isFutureGeneration =
      candidateUfrag !== undefined && !remoteSdp?.includes(`a=ice-ufrag:${candidateUfrag}`);
    if (!connection.remoteDescription || isFutureGeneration) {
      if (this.pending.length >= MAX_PENDING_ICE_CANDIDATES) this.pending.shift();
      this.pending.push(candidate);
      return "queued";
    }
    await connection.addIceCandidate(candidate);
    return "added";
  }

  async flush(connection: IceCandidateConnection): Promise<{ added: number; dropped: number }> {
    if (!connection.remoteDescription) return { added: 0, dropped: 0 };
    const candidates = this.pending.splice(0);
    let added = 0;
    let dropped = 0;
    for (const candidate of candidates) {
      try {
        await connection.addIceCandidate(candidate);
        added += 1;
      } catch {
        // A stale candidate can be rejected during an ICE restart; keep processing newer ones.
        dropped += 1;
      }
    }
    return { added, dropped };
  }

  clear() {
    this.pending = [];
  }

  get size() {
    return this.pending.length;
  }
}

export function isIceCandidateInit(value: unknown): value is RTCIceCandidateInit {
  return (
    typeof value === "object" &&
    value !== null &&
    "candidate" in value &&
    typeof value.candidate === "string"
  );
}
