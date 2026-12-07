import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Mic, MicOff, MonitorOff, MonitorUp, PhoneOff, Video, VideoOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getMe, getProfiles } from "@/lib/data";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/call/$id")({
  head: () => ({
    meta: [
      { title: "通話中｜そらトーク" },
      { name: "description", content: "通話・ビデオ会議" },
      { property: "og:title", content: "通話中｜そらトーク" },
      { property: "og:description", content: "通話・ビデオ会議" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CallPage,
});

const ICE = {
  iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }],
};
type Peer = { id: string; name: string; stream: MediaStream | null };
type Face = { name: string; avatar: string | null };

function CallPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const localRef = useRef<HTMLVideoElement>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const [screenSharing, setScreenSharing] = useState(false);
  const screenControl = useRef<(() => Promise<void>) | null>(null);
  const [peers, setPeers] = useState<Record<string, Peer>>({});
  const [kind, setKind] = useState<"video" | "audio">("video");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [access, setAccess] = useState<"checking" | "passcode" | "ok">("checking");
  const [pw, setPw] = useState("");
  const [faces, setFaces] = useState<Record<string, Face>>({});
  const [myId, setMyId] = useState<string | null>(null);
  const [connectionIssue, setConnectionIssue] = useState(false);

  useEffect(() => {
    supabase.rpc("call_access", { c: id }).then(({ data }) => {
      if (data === "denied" || !data) {
        toast.error("この通話に参加する権限がありません");
        navigate({ to: "/chats" });
        return;
      }
      setAccess(data === "passcode" ? "passcode" : "ok");
    });
  }, [id, navigate]);

  async function submitPw(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase.rpc("verify_call_passcode", { c: id, pw });
    if (error) {
      toast.error(error.message);
      return;
    }
    if (!data) {
      toast.error("パスワードが違います");
      return;
    }
    setAccess("ok");
  }

  useEffect(() => {
    if (access !== "ok") return;
    let closed = false;
    const pcs = new Map<string, RTCPeerConnection>();
    let stream: MediaStream | null = null;
    let screenStream: MediaStream | null = null;
    let screenTrack: MediaStreamTrack | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const me = await getMe();
      const { data: call } = await supabase.from("calls").select("kind").eq("id", id).maybeSingle();
      if (!call) {
        toast.error("通話が見つかりません");
        navigate({ to: "/chats" });
        return;
      }
      const { data: parts } = await supabase.rpc("call_participants", { c: id });
      const allowed = new Set<string>((parts ?? []) as string[]);
      setMyId(me.id);
      setFaces((f) => ({ ...f, [me.id]: { name: me.display_name, avatar: me.avatar_path } }));
      getProfiles([...allowed]).then((ps) => {
        if (!closed)
          setFaces((f) => ({
            ...f,
            ...Object.fromEntries(
              ps.map((x) => [x.id, { name: x.display_name, avatar: x.avatar_path }]),
            ),
          }));
      });
      if (!allowed.has(me.id)) {
        toast.error("この通話に参加する権限がありません");
        navigate({ to: "/chats" });
        return;
      }
      const k = call.kind === "audio" ? "audio" : "video";
      setKind(k);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: k === "video" });
      } catch {
        toast.error("マイク/カメラの使用を許可してください");
        stream = new MediaStream();
      }
      if (closed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      setLocal(stream);

      const ch = supabase.channel(`call-${id}`, {
        config: { presence: { key: me.id }, broadcast: { self: false } },
      });
      channel = ch;
      const signal = (to: string, payload: Record<string, unknown>) =>
        ch.send({ type: "broadcast", event: "signal", payload: { from: me.id, to, ...payload } });

      const getPc = (peerId: string, name: string) => {
        let pc = pcs.get(peerId);
        if (pc) return pc;
        pc = new RTCPeerConnection(ICE);
        pcs.set(peerId, pc);
        stream!.getTracks().forEach((track) => {
          if (track.kind === "video" && screenTrack && screenStream) {
            pc!.addTrack(screenTrack, screenStream);
          } else {
            pc!.addTrack(track, stream!);
          }
        });
        pc.onicecandidate = (e) => {
          if (e.candidate) signal(peerId, { candidate: e.candidate.toJSON() });
        };
        pc.ontrack = (e) =>
          setPeers((p) => ({
            ...p,
            [peerId]: { id: peerId, name: p[peerId]?.name ?? name, stream: e.streams[0] ?? null },
          }));
        pc.oniceconnectionstatechange = () => {
          if (pc!.iceConnectionState === "failed") setConnectionIssue(true);
          else if (pc!.iceConnectionState === "connected" || pc!.iceConnectionState === "completed")
            setConnectionIssue(false);
        };
        setPeers((p) => ({ ...p, [peerId]: p[peerId] ?? { id: peerId, name, stream: null } }));
        return pc;
      };
      const drop = (peerId: string) => {
        pcs.get(peerId)?.close();
        pcs.delete(peerId);
        setPeers((p) => {
          const n = { ...p };
          delete n[peerId];
          return n;
        });
      };

      const stopScreenShare = async () => {
        if (!screenTrack) return;
        const cameraTrack = stream?.getVideoTracks()[0] ?? null;
        screenTrack.onended = null;
        for (const pc of pcs.values()) {
          const sender = pc.getSenders().find((item) => item.track?.kind === "video");
          if (sender) await sender.replaceTrack(cameraTrack);
        }
        screenStream?.getTracks().forEach((track) => track.stop());
        screenTrack = null;
        screenStream = null;
        if (!closed) {
          setScreen(null);
          setScreenSharing(false);
        }
      };

      screenControl.current = async () => {
        if (screenTrack) {
          await stopScreenShare();
          return;
        }
        if (!navigator.mediaDevices?.getDisplayMedia) {
          toast.error("このブラウザーでは画面共有を利用できません");
          return;
        }
        try {
          const display = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          });
          const track = display.getVideoTracks()[0];
          if (!track) {
            display.getTracks().forEach((item) => item.stop());
            toast.error("共有する画面を選択してください");
            return;
          }
          const activePeers = [...pcs.values()];
          if (
            activePeers.some((pc) => !pc.getSenders().some((item) => item.track?.kind === "video"))
          ) {
            display.getTracks().forEach((item) => item.stop());
            toast.error("画面共有の前にカメラを許可してください");
            return;
          }
          screenStream = display;
          screenTrack = track;
          setScreen(display);
          setScreenSharing(true);
          for (const pc of activePeers) {
            const sender = pc.getSenders().find((item) => item.track?.kind === "video");
            if (sender) await sender.replaceTrack(track);
          }
          track.onended = () => void stopScreenShare();
        } catch {
          if (screenTrack) await stopScreenShare();
          toast.error("画面共有を開始できませんでした");
        }
      };

      ch.on("presence", { event: "sync" }, async () => {
        const state = ch.presenceState<{ name: string }>();
        const present = Object.keys(state).filter((k2) => k2 !== me.id && allowed.has(k2));
        for (const pid of [...pcs.keys()]) if (!present.includes(pid)) drop(pid);
        for (const pid of present) {
          const name = state[pid]?.[0]?.name ?? "参加者";
          setPeers((p) => (p[pid] ? { ...p, [pid]: { ...p[pid], name } } : p));
          if (!pcs.has(pid) && me.id < pid) {
            const pc = getPc(pid, name);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            signal(pid, { sdp: pc.localDescription!.toJSON(), name: me.display_name });
          }
        }
      });
      ch.on("broadcast", { event: "signal" }, async ({ payload }) => {
        if (payload.to !== me.id || typeof payload.from !== "string" || !allowed.has(payload.from))
          return;
        const pc = getPc(payload.from, payload.name ?? "参加者");
        if (payload.sdp) {
          await pc.setRemoteDescription(payload.sdp);
          if (payload.sdp.type === "offer") {
            const ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            signal(payload.from, { sdp: pc.localDescription!.toJSON(), name: me.display_name });
          }
        } else if (payload.candidate) {
          try {
            await pc.addIceCandidate(payload.candidate);
          } catch {
            /* ignore */
          }
        }
      });
      ch.subscribe(async (s) => {
        if (s === "SUBSCRIBED") await ch.track({ name: me.display_name });
      });
    })();

    return () => {
      closed = true;
      screenControl.current = null;
      screenStream?.getTracks().forEach((track) => track.stop());
      pcs.forEach((pc) => pc.close());
      stream?.getTracks().forEach((t) => t.stop());
      if (channel) supabase.removeChannel(channel);
    };
  }, [id, navigate, access]);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = screen ?? local;
  }, [local, screen, cam]);

  const toggle = (type: "audio" | "video") => {
    local
      ?.getTracks()
      .filter((t) => t.kind === type)
      .forEach((t) => (t.enabled = !t.enabled));
    if (type === "audio") setMic((v) => !v);
    else setCam((v) => !v);
  };

  const list = Object.values(peers);
  if (access !== "ok")
    return (
      <div className="flex h-full items-center justify-center rounded-3xl bg-stage p-4 text-stage-foreground">
        {access === "passcode" ? (
          <form
            onSubmit={submitPw}
            className="w-full max-w-sm space-y-3 rounded-3xl bg-card p-6 text-card-foreground"
          >
            <h1 className="text-lg font-bold">会議のパスワード</h1>
            <p className="text-sm text-muted-foreground">
              この会議に入るにはパスワードが必要です。
            </p>
            <Input
              type="password"
              autoFocus
              maxLength={20}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              aria-label="会議のパスワード"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                className="flex-1"
                onClick={() => navigate({ to: "/chats" })}
              >
                やめる
              </Button>
              <Button className="flex-1" disabled={!pw}>
                参加する
              </Button>
            </div>
          </form>
        ) : (
          <p className="opacity-80">確認しています…</p>
        )}
      </div>
    );
  const tiles = list.length + 1;
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl bg-stage p-3 text-stage-foreground sm:p-4">
      <p className="mb-2 shrink-0 text-sm opacity-80">
        {list.length === 0 ? "相手の参加を待っています…" : `${tiles}人が参加中`}
      </p>
      {connectionIssue && (
        <div
          role="alert"
          className="mb-2 shrink-0 rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-sm"
        >
          この回線では通話を接続できませんでした。TURN中継を使わない無料接続のため、一部のWi-Fi、VPN、ファイアウォールでは接続できないことがあります。Wi-Fiとモバイル回線を切り替えて再試行してください。
        </div>
      )}
      <div
        className={`grid min-h-0 flex-1 auto-rows-fr gap-2 sm:gap-3 ${tiles >= 4 ? "grid-cols-2 md:grid-cols-3" : tiles >= 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}
      >
        <Tile
          name="あなた"
          userId={myId}
          avatar={myId ? (faces[myId]?.avatar ?? null) : null}
          initial={myId ? faces[myId]?.name : undefined}
        >
          {kind === "video" && (cam || screenSharing) && (
            <video
              ref={localRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full -scale-x-100 object-cover"
            />
          )}
        </Tile>
        {list.map((p) => (
          <Remote
            key={p.id}
            peer={p}
            video={kind === "video"}
            avatar={faces[p.id]?.avatar ?? null}
          />
        ))}
      </div>
      <div className="mt-3 flex shrink-0 justify-center gap-3">
        <Button
          size="lg"
          variant="secondary"
          className="rounded-full"
          onClick={() => toggle("audio")}
          aria-label={mic ? "マイクをオフ" : "マイクをオン"}
        >
          {mic ? <Mic /> : <MicOff />}
        </Button>
        {kind === "video" && (
          <Button
            size="lg"
            variant="secondary"
            className="rounded-full"
            onClick={() => toggle("video")}
            aria-label={cam ? "カメラをオフ" : "カメラをオン"}
            disabled={screenSharing}
          >
            {cam ? <Video /> : <VideoOff />}
          </Button>
        )}
        {kind === "video" && (
          <Button
            size="lg"
            variant="secondary"
            className="rounded-full"
            onClick={() => void screenControl.current?.()}
            aria-label={screenSharing ? "画面共有を停止" : "画面共有を開始"}
            title={screenSharing ? "画面共有を停止" : "画面共有"}
          >
            {screenSharing ? <MonitorOff /> : <MonitorUp />}
          </Button>
        )}
        <Button
          size="lg"
          variant="destructive"
          className="rounded-full"
          onClick={() => navigate({ to: "/chats" })}
          aria-label="退出"
        >
          <PhoneOff /> 退出
        </Button>
      </div>
    </div>
  );
}

function Tile({
  name,
  children,
  userId,
  avatar,
  initial,
}: {
  name: string;
  children?: React.ReactNode;
  userId?: string | null;
  avatar: string | null;
  initial?: string | undefined;
}) {
  return (
    <div className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-2xl bg-foreground/40">
      {children}
      {!children && (
        <UserAvatar
          name={initial ?? name}
          path={avatar}
          userId={userId ?? undefined}
          className="h-20 w-20 text-3xl sm:h-24 sm:w-24"
        />
      )}
      <span className="absolute bottom-2 left-2 rounded-full bg-foreground/60 px-3 py-1 text-xs">
        {name}
      </span>
    </div>
  );
}

function Remote({ peer, video, avatar }: { peer: Peer; video: boolean; avatar: string | null }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current && peer.stream) ref.current.srcObject = peer.stream;
  }, [peer.stream]);
  return (
    <Tile name={peer.name} avatar={avatar} userId={peer.id}>
      {video && peer.stream ? (
        <video ref={ref} autoPlay playsInline className="h-full w-full object-cover" />
      ) : (
        <>
          <audio ref={ref} autoPlay />
          <UserAvatar
            name={peer.name}
            path={avatar}
            className="h-20 w-20 text-3xl sm:h-24 sm:w-24"
          />
        </>
      )}
    </Tile>
  );
}
