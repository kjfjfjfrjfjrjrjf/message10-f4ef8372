import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AudioPresets,
  LocalVideoTrack,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  type Participant,
} from "livekit-client";
import {
  Maximize2,
  Minimize2,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Settings2,
  SwitchCamera,
  Video,
  VideoOff,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { applySfuDeviceToggle } from "@/lib/call-toggle";
import { getMe, getProfiles } from "@/lib/data";
import {
  getScreenShareConstraints,
  getCallParticipantPage,
  getCameraSwitchConstraints,
  CALL_VIDEO_RESOLUTION,
  CALL_VIDEO_MAX_BITRATE,
  CALL_SCREEN_SHARE_MAX_BITRATE,
  CALL_VIDEO_SIMULCAST_LAYERS,
  CALL_CAMERA_DEGRADATION_PREFERENCE,
  CALL_SCREEN_SHARE_DEGRADATION_PREFERENCE,
  getNextCameraDevice,
  replaceCallCameraTrack,
  getCallMediaErrorMessage,
  setCallAudioOutput,
  requestCallMedia,
  shouldSubscribeCallTrack,
  updateCallTrackSubscription,
  mergeCallNetworkStats,
  summarizeCallNetworkStats,
  type CallNetworkStats,
} from "@/lib/call-media";
import { getLiveKitConnection, type LiveKitConnection } from "@/lib/livekit.functions";
import {
  isIceCandidateInit,
  MAX_PENDING_ICE_CANDIDATES,
  PendingIceCandidates,
} from "@/lib/ice-candidates";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { setChatConversationActive } from "@/lib/chat-layout-preferences";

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
  iceCandidatePoolSize: 2,
};

async function replaceSfuCameraTrack(room: Room, deviceId: string) {
  const cameraTrack = room.localParticipant
    .getTrackPublications()
    .find((publication) => publication.source === Track.Source.Camera)?.track;
  if (!(cameraTrack instanceof LocalVideoTrack))
    throw new Error("The call has no published camera track");

  // setDeviceId stops the current camera before opening the next one, which is
  // much faster on phones and tablets than opening two cameras at once.
  try {
    const switched = await cameraTrack.setDeviceId({ exact: deviceId });
    if (switched) return;
  } catch (error) {
    // Some browsers (notably mobile Safari) reject setDeviceId even though
    // getUserMedia can open the selected device. Use the replacement path below.
    console.warn("LiveKit setDeviceId failed; falling back to track replacement", error);
  }
  await replaceCallCameraTrack(
    deviceId,
    (constraints) => navigator.mediaDevices.getUserMedia(constraints),
    (track) => cameraTrack.replaceTrack(track, false),
  );
}

type Peer = { id: string; userId?: string; name: string; stream: MediaStream | null };
type Face = { name: string; avatar: string | null };
type PeerConnectionStatus = "connecting" | "connected" | "reconnecting" | "failed";
type CallPeer = Peer & { status: PeerConnectionStatus };

function CallPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const callStageRef = useRef<HTMLDivElement>(null);
  const localRef = useRef<HTMLVideoElement>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const [screenSharing, setScreenSharing] = useState(false);
  const screenControl = useRef<(() => Promise<void>) | null>(null);
  const cameraSwitchControl = useRef<((deviceId?: string) => Promise<void>) | null>(null);
  const localPreviewUpdate = useRef<(() => void) | null>(null);
  const [peers, setPeers] = useState<Record<string, CallPeer>>({});
  const [participantPage, setParticipantPage] = useState(0);
  const [kind, setKind] = useState<"video" | "audio">("video");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [microphoneDevices, setMicrophoneDevices] = useState<MediaDeviceInfo[]>([]);
  const [speakerDevices, setSpeakerDevices] = useState<MediaDeviceInfo[]>([]);
  const cameraDevicesRef = useRef<MediaDeviceInfo[]>([]);
  const [activeCameraId, setActiveCameraId] = useState("");
  const activeCameraIdRef = useRef("");
  const previousCameraIdRef = useRef("");
  const cameraRecoveryInFlightRef = useRef(false);
  const [activeMicrophoneId, setActiveMicrophoneId] = useState("");
  const [activeSpeakerId, setActiveSpeakerId] = useState("");
  const [audioOutputSupported, setAudioOutputSupported] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cameraSwitching, setCameraSwitching] = useState(false);
  const [cameraSwitchReady, setCameraSwitchReady] = useState(false);
  const [callFullscreen, setCallFullscreen] = useState(false);
  const [access, setAccess] = useState<"checking" | "passcode" | "ok">("checking");
  const [pw, setPw] = useState("");
  const [faces, setFaces] = useState<Record<string, Face>>({});
  const [myId, setMyId] = useState<string | null>(null);
  const [transport, setTransport] = useState<"checking" | "mesh" | "sfu" | "unavailable">(
    "checking",
  );
  const [sfuConnection, setSfuConnection] = useState<Extract<
    LiveKitConnection,
    { enabled: true }
  > | null>(null);
  const [sfuConnected, setSfuConnected] = useState(false);
  const [localMediaReady, setLocalMediaReady] = useState(false);
  const [networkStats, setNetworkStats] = useState<CallNetworkStats>({
    roundTripTimeMs: null,
    packetLossPercent: null,
    quality: "unknown",
  });
  const sfuRoom = useRef<Room | null>(null);
  const visibleParticipantIds = useRef(new Set<string>());
  const desiredTrackSubscriptions = useRef(new Map<string, boolean>());
  const retryConnections = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (access !== "ok" || !navigator.mediaDevices?.enumerateDevices) return;
    let active = true;
    const refreshDevices = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (!active) return;
        const cameras = devices.filter((device) => device.kind === "videoinput");
        const microphones = devices.filter((device) => device.kind === "audioinput");
        const supportsAudioOutput =
          typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
        const speakers = supportsAudioOutput
          ? devices.filter((device) => device.kind === "audiooutput")
          : [];
        const room = sfuRoom.current;
        const trackDeviceId = local?.getVideoTracks()[0]?.getSettings().deviceId;
        const roomDeviceId = room?.getActiveDevice("videoinput");
        const currentDeviceId = activeCameraIdRef.current || trackDeviceId || roomDeviceId || "";
        const currentCameraMissing =
          !!currentDeviceId && !cameras.some((device) => device.deviceId === currentDeviceId);
        const recoveryDevice = cameras.find(
          (device) => device.deviceId === previousCameraIdRef.current,
        );
        cameraDevicesRef.current = cameras;
        setCameraDevices(cameras);
        setMicrophoneDevices(microphones);
        setSpeakerDevices(speakers);
        setAudioOutputSupported(supportsAudioOutput);
        if (currentDeviceId && cameras.some((device) => device.deviceId === currentDeviceId)) {
          activeCameraIdRef.current = currentDeviceId;
          setActiveCameraId(currentDeviceId);
        } else if (!currentCameraMissing && cameras[0]) {
          activeCameraIdRef.current = cameras[0].deviceId;
          setActiveCameraId(cameras[0].deviceId);
        }
        if (
          currentCameraMissing &&
          recoveryDevice &&
          !cameraRecoveryInFlightRef.current &&
          cameraSwitchControl.current
        ) {
          cameraRecoveryInFlightRef.current = true;
          void cameraSwitchControl.current(recoveryDevice.deviceId).finally(() => {
            cameraRecoveryInFlightRef.current = false;
          });
        }
        const microphoneId =
          room?.getActiveDevice("audioinput") ??
          local?.getAudioTracks()[0]?.getSettings().deviceId ??
          "";
        setActiveMicrophoneId(microphoneId);
        const speakerId = speakers.some((device) => device.deviceId === activeSpeakerId)
          ? activeSpeakerId
          : "";
        setActiveSpeakerId(speakerId);
      } catch (error) {
        console.error("Could not enumerate call media devices", error);
      }
    };
    const mediaDevices = navigator.mediaDevices;
    const onDeviceChange = () => void refreshDevices();
    void refreshDevices();
    mediaDevices.addEventListener("devicechange", onDeviceChange);
    return () => {
      active = false;
      mediaDevices.removeEventListener("devicechange", onDeviceChange);
    };
  }, [access, activeSpeakerId, local, sfuConnected, transport]);

  useEffect(() => {
    setCameraSwitchReady(false);
  }, [access, transport]);

  useEffect(() => {
    setChatConversationActive(true);
    return () => setChatConversationActive(false);
  }, []);

  useEffect(() => {
    const syncFullscreen = () =>
      setCallFullscreen(document.fullscreenElement === callStageRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  async function toggleCallFullscreen() {
    const stage = callStageRef.current;
    if (!stage) return;
    try {
      if (document.fullscreenElement === stage) await document.exitFullscreen();
      else if (typeof stage.requestFullscreen === "function") await stage.requestFullscreen();
      else toast.error("このブラウザーでは全画面表示を利用できません");
    } catch (error) {
      console.error("Could not toggle call fullscreen", error);
      toast.error("全画面表示に切り替えられませんでした");
    }
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc("call_access", { c: id });
        if (!active) return;
        if (error) {
          console.error("Could not verify call access", error);
          toast.error("通話への参加権限を確認できませんでした");
          navigate({ to: "/chats" });
          return;
        }
        if (data === "denied" || !data) {
          toast.error("この通話に参加する権限がありません");
          navigate({ to: "/chats" });
          return;
        }
        setAccess(data === "passcode" ? "passcode" : "ok");
      } catch (error) {
        if (!active) return;
        console.error("Could not verify call access", error);
        toast.error("通話への参加権限を確認できませんでした");
        navigate({ to: "/chats" });
      }
    })();
    return () => {
      active = false;
    };
  }, [id, navigate]);

  async function submitPw(e: React.FormEvent) {
    e.preventDefault();
    try {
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
    } catch (error) {
      console.error("Could not verify call passcode", error);
      toast.error("パスワードを確認できませんでした");
    }
  }

  async function switchCallDevice(kind: "videoinput" | "audioinput", deviceId: string) {
    const room = sfuRoom.current;
    if (!room || !localMediaReady) {
      toast.error("通話デバイスを切り替えられません。通話接続を確認してください");
      return;
    }
    try {
      if (kind === "videoinput") {
        await replaceSfuCameraTrack(room, deviceId);
      } else {
        const switched = await room.switchActiveDevice(kind, deviceId, true);
        if (!switched) throw new Error(`Could not activate ${kind} device`);
      }
      if (kind === "videoinput") {
        activeCameraIdRef.current = deviceId;
        setActiveCameraId(deviceId);
      } else {
        setActiveMicrophoneId(deviceId);
      }
      localPreviewUpdate.current?.();
    } catch (error) {
      console.error(`Could not switch call ${kind}`, error);
      toast.error(getCallMediaErrorMessage(error, kind === "videoinput" ? "video" : "audio"));
    }
  }

  async function switchCallSpeaker(deviceId: string) {
    try {
      const elements = Array.from(document.querySelectorAll<HTMLMediaElement>("audio, video"));
      await Promise.all(elements.map((element) => setCallAudioOutput(element, deviceId)));
      setActiveSpeakerId(deviceId);
    } catch (error) {
      console.error("Could not switch call audio output", error);
      toast.error("スピーカーを切り替えられませんでした");
    }
  }

  useEffect(() => {
    if (access !== "ok") {
      setTransport("checking");
      setSfuConnection(null);
      setSfuConnected(false);
      setLocalMediaReady(false);
      retryConnections.current = null;
      return;
    }
    let active = true;
    const requestSfuConnection = () => {
      setTransport("checking");
      void getLiveKitConnection({ data: { callId: id } })
        .then((connection) => {
          if (!active) return;
          setSfuConnection(connection);
          setTransport("sfu");
        })
        .catch((error: unknown) => {
          console.error("LiveKit connection setup failed", error);
          if (!active) return;
          toast.error("SFUに接続できません。LiveKitのサーバー設定を確認してください");
          setSfuConnection(null);
          setTransport("unavailable");
        });
    };
    retryConnections.current = requestSfuConnection;
    requestSfuConnection();
    return () => {
      active = false;
      if (retryConnections.current === requestSfuConnection) retryConnections.current = null;
    };
  }, [access, id]);

  useEffect(() => {
    if (access !== "ok" || transport !== "sfu" || !sfuConnection) return;
    let closed = false;
    let statsTimer: ReturnType<typeof setInterval> | undefined;
    let statsInFlight = false;
    let statsCursor = 0;
    setLocalMediaReady(false);
    setNetworkStats({ roundTripTimeMs: null, packetLossPercent: null, quality: "unknown" });
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: {
        resolution: CALL_VIDEO_RESOLUTION,
        frameRate: { ideal: CALL_VIDEO_RESOLUTION.frameRate },
      },
      publishDefaults: {
        audioPreset: AudioPresets.speech,
        dtx: true,
        red: true,
        videoEncoding: {
          maxBitrate: CALL_VIDEO_MAX_BITRATE,
          maxFramerate: CALL_VIDEO_RESOLUTION.frameRate,
        },
        videoSimulcastLayers: CALL_VIDEO_SIMULCAST_LAYERS,
        screenShareEncoding: {
          maxBitrate: CALL_SCREEN_SHARE_MAX_BITRATE,
          maxFramerate: CALL_VIDEO_RESOLUTION.frameRate,
        },
      },
    });
    sfuRoom.current = room;
    const subscriptions = desiredTrackSubscriptions.current;
    const visibleParticipants = visibleParticipantIds.current;
    const profiles = new Map<string, Face>();
    const updateRemote = (participant: Participant, status: PeerConnectionStatus = "connected") => {
      const separator = participant.identity.indexOf(":");
      if (separator < 1) return;
      const userId = participant.identity.slice(0, separator);
      const face = profiles.get(userId);
      const publications = participant
        .getTrackPublications()
        .filter((publication) => !publication.isMuted && publication.track?.mediaStreamTrack);
      const screenVideo = publications.find(
        (publication) =>
          publication.source === Track.Source.ScreenShare && publication.kind === Track.Kind.Video,
      );
      // Show only one video track: a screen share wins over the camera.
      const tracks = publications
        .filter(
          (publication) =>
            publication.kind !== Track.Kind.Video || !screenVideo || publication === screenVideo,
        )
        .map((publication) => publication.track?.mediaStreamTrack)
        .filter((track): track is MediaStreamTrack => track instanceof MediaStreamTrack);
      setPeers((current) => ({
        ...current,
        [participant.identity]: {
          id: participant.identity,
          userId,
          name: face?.name ?? "参加者",
          stream: tracks.length ? new MediaStream(tracks) : null,
          status,
        },
      }));
    };
    const updateLocal = () => {
      const cameraTracks: MediaStreamTrack[] = [];
      const screenTracks: MediaStreamTrack[] = [];
      for (const publication of room.localParticipant.getTrackPublications()) {
        const track = publication.track?.mediaStreamTrack;
        if (!track || publication.isMuted || track.readyState === "ended") continue;
        if (publication.source === Track.Source.ScreenShare && track.kind === "video")
          screenTracks.push(track);
        else cameraTracks.push(track);
      }
      setLocal(cameraTracks.length ? new MediaStream(cameraTracks) : null);
      setScreen(screenTracks.length ? new MediaStream(screenTracks) : null);
      setScreenSharing(screenTracks.length > 0);
    };
    localPreviewUpdate.current = updateLocal;
    const removeRemote = (participant: Participant) => {
      for (const publication of participant.getTrackPublications()) {
        if (publication instanceof RemoteTrackPublication)
          subscriptions.delete(publication.trackSid);
      }
      setPeers((current) => {
        const next = { ...current };
        delete next[participant.identity];
        return next;
      });
    };

    room.on(RoomEvent.ParticipantConnected, (participant) => updateRemote(participant));
    room.on(RoomEvent.TrackPublished, (publication, participant) => {
      if (!(publication instanceof RemoteTrackPublication)) return;
      updateCallTrackSubscription(
        publication,
        shouldSubscribeCallTrack(
          publication.kind === Track.Kind.Audio ? "audio" : "video",
          visibleParticipants.has(participant.identity),
        ),
        subscriptions,
      );
    });
    room.on(RoomEvent.ParticipantDisconnected, removeRemote);
    room.on(RoomEvent.TrackSubscribed, (_track, _publication, participant) =>
      updateRemote(participant),
    );
    room.on(RoomEvent.TrackUnsubscribed, (_track, _publication, participant) =>
      updateRemote(participant),
    );
    room.on(RoomEvent.LocalTrackPublished, updateLocal);
    room.on(RoomEvent.TrackMuted, (_publication, participant) => {
      if (participant === room.localParticipant) updateLocal();
      else updateRemote(participant);
    });
    room.on(RoomEvent.TrackUnmuted, (_publication, participant) => {
      if (participant === room.localParticipant) updateLocal();
      else updateRemote(participant);
    });
    room.on(RoomEvent.LocalTrackUnpublished, updateLocal);
    room.on(RoomEvent.Reconnecting, () => {
      setSfuConnected(false);
      setLocalMediaReady(false);
      setNetworkStats({ roundTripTimeMs: null, packetLossPercent: null, quality: "unknown" });
      setPeers((current) =>
        Object.fromEntries(
          Object.entries(current).map(([key, peer]) => [key, { ...peer, status: "reconnecting" }]),
        ),
      );
    });
    room.on(RoomEvent.Reconnected, () => {
      setSfuConnected(true);
      setLocalMediaReady(true);
      for (const participant of room.remoteParticipants.values()) updateRemote(participant);
    });
    room.on(RoomEvent.Disconnected, () => {
      if (closed) return;
      setSfuConnected(false);
      setLocalMediaReady(false);
      setTransport("unavailable");
      setNetworkStats({ roundTripTimeMs: null, packetLossPercent: null, quality: "unknown" });
      setPeers((current) =>
        Object.fromEntries(
          Object.entries(current).map(([key, peer]) => [key, { ...peer, status: "failed" }]),
        ),
      );
      toast.error("SFUとの接続が切れました。再接続をお試しください");
    });

    const connect = async () => {
      try {
        const connectionPreparation = room.prepareConnection(
          sfuConnection.serverUrl,
          sfuConnection.token,
        );
        const [me, [{ data: call, error: callError }, { data: parts, error: partsError }]] =
          await Promise.all([
            getMe(),
            Promise.all([
              supabase.from("calls").select("kind").eq("id", id).maybeSingle(),
              supabase.rpc("call_participants", { c: id }),
            ]),
          ]);
        if (closed) return;
        const allowed = new Set<string>((parts ?? []) as string[]);
        if (callError || partsError || !call || !allowed.has(me.id)) {
          toast.error("この通話の参加者を確認できませんでした");
          navigate({ to: "/chats" });
          return;
        }
        const peerProfilesPromise = getProfiles([...allowed]);
        profiles.set(me.id, { name: me.display_name, avatar: me.avatar_path });
        setMyId(me.id);
        setKind(call.kind === "audio" ? "audio" : "video");
        const [peerProfiles] = await Promise.all([
          peerProfilesPromise,
          connectionPreparation.then(() => {
            if (closed) return;
            return room.connect(sfuConnection.serverUrl, sfuConnection.token, {
              autoSubscribe: false,
              subscriberAllowPause: true,
            });
          }),
        ]);
        if (closed) {
          void room.disconnect();
          return;
        }
        for (const profile of peerProfiles)
          profiles.set(profile.id, { name: profile.display_name, avatar: profile.avatar_path });
        setFaces(Object.fromEntries(profiles));
        setSfuConnected(true);
        const refreshNetworkStats = async () => {
          if (statsInFlight) return;
          statsInFlight = true;
          try {
            const localPublications = room.localParticipant
              .getTrackPublications()
              .filter((publication) => !!publication.track)
              .slice(0, 12);
            const remotePublications = [...room.remoteParticipants.values()]
              .flatMap((participant) => participant.getTrackPublications())
              .filter((publication) => !!publication.track);
            const batchSize = Math.min(12 - localPublications.length, remotePublications.length);
            const offset = statsCursor % Math.max(1, remotePublications.length);
            const sampledRemotePublications = Array.from(
              { length: batchSize },
              (_, index) => remotePublications[(offset + index) % remotePublications.length],
            ).filter(
              (publication): publication is (typeof remotePublications)[number] =>
                publication !== undefined,
            );
            const publications = [...localPublications, ...sampledRemotePublications];
            statsCursor = (offset + batchSize) % Math.max(1, remotePublications.length);
            const reports = (
              await Promise.all(
                publications.map(async (publication) => {
                  try {
                    return await publication.track?.getRTCStatsReport();
                  } catch {
                    return undefined;
                  }
                }),
              )
            ).filter((report): report is RTCStatsReport => !!report);
            if (!closed) {
              const sample = summarizeCallNetworkStats(reports);
              setNetworkStats((current) => mergeCallNetworkStats(current, sample));
            }
          } finally {
            statsInFlight = false;
          }
        };
        statsTimer = setInterval(() => void refreshNetworkStats(), 5_000);
        void refreshNetworkStats();
        for (const participant of room.remoteParticipants.values()) {
          updateRemote(participant);
          for (const publication of participant.getTrackPublications()) {
            if (!(publication instanceof RemoteTrackPublication)) continue;
            updateCallTrackSubscription(
              publication,
              shouldSubscribeCallTrack(
                publication.kind === Track.Kind.Audio ? "audio" : "video",
                visibleParticipants.has(participant.identity),
              ),
              subscriptions,
            );
          }
        }
        const microphoneSetup = room.localParticipant.setMicrophoneEnabled(true).catch((error) => {
          console.error("Could not start call microphone", error);
          setMic(false);
          toast.error(getCallMediaErrorMessage(error, "audio"));
        });
        const cameraSetup =
          call.kind === "audio"
            ? Promise.resolve()
            : room.localParticipant
                .setCameraEnabled(
                  true,
                  {
                    resolution: CALL_VIDEO_RESOLUTION,
                    frameRate: { ideal: CALL_VIDEO_RESOLUTION.frameRate },
                  },
                  {
                    degradationPreference: CALL_CAMERA_DEGRADATION_PREFERENCE,
                  },
                )
                .catch((error) => {
                  console.error("Could not start call camera", error);
                  setCam(false);
                  toast.error(getCallMediaErrorMessage(error, "video"));
                });
        await Promise.all([microphoneSetup, cameraSetup]);
        updateLocal();
        setLocalMediaReady(true);
        cameraSwitchControl.current = async (requestedDeviceId) => {
          const activeDeviceId =
            activeCameraIdRef.current || room.getActiveDevice("videoinput") || "";
          const device = requestedDeviceId
            ? cameraDevicesRef.current.find((item) => item.deviceId === requestedDeviceId)
            : getNextCameraDevice(cameraDevicesRef.current, activeDeviceId);
          if (!device) return;
          setCameraSwitching(true);
          try {
            await replaceSfuCameraTrack(room, device.deviceId);
            if (activeDeviceId && activeDeviceId !== device.deviceId) {
              previousCameraIdRef.current = activeDeviceId;
            }
            activeCameraIdRef.current = device.deviceId;
            setActiveCameraId(device.deviceId);
            updateLocal();
          } catch (error) {
            console.error("LiveKit camera switch failed", error);
            toast.error("カメラを切り替えられませんでした");
          } finally {
            setCameraSwitching(false);
          }
        };
        setCameraSwitchReady(true);
        screenControl.current = async () => {
          try {
            if (room.localParticipant.isScreenShareEnabled) {
              await room.localParticipant.setScreenShareEnabled(false);
            } else {
              await room.localParticipant.setScreenShareEnabled(
                true,
                {
                  resolution: CALL_VIDEO_RESOLUTION,
                  audio: false,
                },
                {
                  degradationPreference: CALL_SCREEN_SHARE_DEGRADATION_PREFERENCE,
                },
              );
            }
            updateLocal();
          } catch (error) {
            console.error("Could not toggle call screen sharing", error);
            toast.error(getCallMediaErrorMessage(error, "screen"));
          }
        };
      } catch (error) {
        if (closed) return;
        console.error("LiveKit room connection failed", error);
        toast.error("SFUに接続できません。LiveKitのサーバー状態を確認してください");
        setSfuConnected(false);
        setLocalMediaReady(false);
        setSfuConnection(null);
        setTransport("unavailable");
      }
    };
    void connect();

    return () => {
      closed = true;
      subscriptions.clear();
      visibleParticipants.clear();
      if (statsTimer !== undefined) clearInterval(statsTimer);
      if (sfuRoom.current === room) sfuRoom.current = null;
      localPreviewUpdate.current = null;
      screenControl.current = null;
      cameraSwitchControl.current = null;
      void room.disconnect();
    };
  }, [access, id, navigate, sfuConnection, transport]);

  useEffect(() => {
    if (access !== "ok" || transport !== "mesh") return;
    let closed = false;
    const pcs = new Map<string, RTCPeerConnection>();
    setCameraSwitchReady(false);
    setNetworkStats({ roundTripTimeMs: null, packetLossPercent: null, quality: "unknown" });
    let statsCursor = 0;
    const statsTimer = setInterval(() => {
      const connections = [...pcs.values()].filter(
        (pc) => pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed",
      );
      if (!connections.length) {
        setNetworkStats({ roundTripTimeMs: null, packetLossPercent: null, quality: "unknown" });
        return;
      }
      const batchSize = Math.min(6, connections.length);
      const start = statsCursor % connections.length;
      statsCursor = (start + batchSize) % connections.length;
      const batch = Array.from(
        { length: batchSize },
        (_, index) => connections[(start + index) % connections.length],
      ).filter((pc): pc is RTCPeerConnection => pc !== undefined);
      void Promise.all(batch.map((pc) => pc.getStats().catch(() => null))).then((reports) => {
        if (!closed) {
          const sample = summarizeCallNetworkStats(
            reports.filter((report): report is RTCStatsReport => !!report),
          );
          setNetworkStats((current) => mergeCallNetworkStats(current, sample));
        }
      });
    }, 5_000);
    const incomingCandidates = new Map<string, PendingIceCandidates>();
    const outgoingCandidates = new Map<string, RTCIceCandidateInit[]>();
    const localDescriptionAnnounced = new Set<string>();
    const restartTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const restartAttempts = new Map<string, number>();
    const restartInFlight = new Set<string>();
    const pendingRestarts = new Set<string>();
    const incomingSignalQueues = new Map<string, Promise<void>>();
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
        const media = await requestCallMedia(k, (constraints) =>
          navigator.mediaDevices.getUserMedia(constraints),
        );
        stream = media.stream;
        setKind(media.kind);
        if (media.cameraUnavailable) toast.info("カメラを利用できないため、音声のみで参加します");
      } catch {
        toast.error("マイクの使用を許可してください");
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

      const clearRestartTimer = (peerId: string) => {
        const timer = restartTimers.get(peerId);
        if (timer !== undefined) clearTimeout(timer);
        restartTimers.delete(peerId);
      };
      const setPeerStatus = (peerId: string, name: string, status: PeerConnectionStatus) => {
        setPeers((current) => ({
          ...current,
          [peerId]: {
            id: peerId,
            name: current[peerId]?.name ?? name,
            stream: current[peerId]?.stream ?? null,
            status,
          },
        }));
      };
      const setLocalDescriptionAndSignal = async (
        pc: RTCPeerConnection,
        peerId: string,
        name: string,
        description: RTCSessionDescriptionInit,
      ) => {
        localDescriptionAnnounced.delete(peerId);
        outgoingCandidates.set(peerId, []);
        await pc.setLocalDescription(description);
        if (!pc.localDescription) throw new Error("Local SDP was not created");
        await signal(peerId, { sdp: pc.localDescription.toJSON(), name });
        while (true) {
          const queued = outgoingCandidates.get(peerId) ?? [];
          outgoingCandidates.set(peerId, []);
          if (queued.length === 0) {
            localDescriptionAnnounced.add(peerId);
            break;
          }
          for (const candidate of queued) await signal(peerId, { candidate });
        }
      };
      const scheduleIceRestart = (peerId: string, delay: number) => {
        clearRestartTimer(peerId);
        const timer = setTimeout(() => {
          restartTimers.delete(peerId);
          const pc = pcs.get(peerId);
          if (
            !pc ||
            closed ||
            pc.iceConnectionState === "connected" ||
            pc.iceConnectionState === "completed"
          )
            return;
          restartInFlight.delete(peerId);
          requestIceRestart(peerId);
        }, delay);
        restartTimers.set(peerId, timer);
      };
      function performIceRestart(peerId: string) {
        const pc = pcs.get(peerId);
        if (!pc || closed || me.id >= peerId || restartInFlight.has(peerId)) return;
        if (!pc.remoteDescription || pc.signalingState !== "stable") {
          pendingRestarts.add(peerId);
          return;
        }
        const attempts = restartAttempts.get(peerId) ?? 0;
        if (attempts >= 2) {
          setPeerStatus(peerId, "参加者", "failed");
          return;
        }
        clearRestartTimer(peerId);
        restartAttempts.set(peerId, attempts + 1);
        restartInFlight.add(peerId);
        setPeerStatus(peerId, "参加者", "reconnecting");
        void (async () => {
          try {
            const offer = await pc.createOffer({ iceRestart: true });
            await setLocalDescriptionAndSignal(pc, peerId, me.display_name, offer);
            scheduleIceRestart(peerId, 7_000);
          } catch {
            restartInFlight.delete(peerId);
            if (attempts + 1 < 2) scheduleIceRestart(peerId, 2_000);
            else setPeerStatus(peerId, "参加者", "failed");
          }
        })();
      }
      function requestIceRestart(peerId: string, force = false) {
        if (!pcs.has(peerId) || closed) return;
        if (force) {
          clearRestartTimer(peerId);
          restartAttempts.set(peerId, 0);
          restartInFlight.delete(peerId);
          pendingRestarts.delete(peerId);
        } else if (restartTimers.has(peerId)) {
          return;
        }
        if (me.id > peerId) {
          const attempts = restartAttempts.get(peerId) ?? 0;
          if (attempts >= 2) {
            setPeerStatus(peerId, "参加者", "failed");
            return;
          }
          restartAttempts.set(peerId, attempts + 1);
        }
        setPeerStatus(peerId, "参加者", "reconnecting");
        if (me.id < peerId) performIceRestart(peerId);
        else {
          void signal(peerId, { iceRestartRequest: true, forceIceRestart: force });
          scheduleIceRestart(peerId, 7_000);
        }
      }

      const getPc = (peerId: string, name: string) => {
        let pc = pcs.get(peerId);
        if (pc) return pc;
        pc = new RTCPeerConnection(ICE);
        pcs.set(peerId, pc);
        incomingCandidates.set(peerId, new PendingIceCandidates());
        outgoingCandidates.set(peerId, []);
        stream!.getTracks().forEach((track) => {
          if (track.kind === "video" && screenTrack && screenStream) {
            pc!.addTrack(screenTrack, screenStream);
          } else {
            pc!.addTrack(track, stream!);
          }
        });
        pc.onicecandidate = (e) => {
          if (!e.candidate) return;
          const candidate = e.candidate.toJSON();
          if (!localDescriptionAnnounced.has(peerId)) {
            const queued = outgoingCandidates.get(peerId) ?? [];
            if (queued.length >= MAX_PENDING_ICE_CANDIDATES) queued.shift();
            queued.push(candidate);
            outgoingCandidates.set(peerId, queued);
            return;
          }
          void signal(peerId, { candidate });
        };
        pc.ontrack = (e) =>
          setPeers((p) => ({
            ...p,
            [peerId]: {
              id: peerId,
              name: p[peerId]?.name ?? name,
              stream: e.streams[0] ?? null,
              status: p[peerId]?.status ?? "connecting",
            },
          }));
        pc.oniceconnectionstatechange = () => {
          const state = pc!.iceConnectionState;
          if (state === "connected" || state === "completed") {
            clearRestartTimer(peerId);
            restartAttempts.set(peerId, 0);
            restartInFlight.delete(peerId);
            pendingRestarts.delete(peerId);
            setPeerStatus(peerId, name, "connected");
          } else if (state === "failed") {
            setPeerStatus(peerId, name, "reconnecting");
            requestIceRestart(peerId);
          } else if (state === "disconnected") {
            setPeerStatus(peerId, name, "reconnecting");
            if (!restartTimers.has(peerId)) scheduleIceRestart(peerId, 4_000);
          } else if (state === "checking" || state === "new") {
            setPeerStatus(
              peerId,
              name,
              (restartAttempts.get(peerId) ?? 0) > 0 ? "reconnecting" : "connecting",
            );
          }
        };
        pc.onsignalingstatechange = () => {
          if (pc!.signalingState === "stable" && pendingRestarts.delete(peerId))
            requestIceRestart(peerId);
        };
        setPeerStatus(peerId, name, "connecting");
        return pc;
      };
      const drop = (peerId: string) => {
        clearRestartTimer(peerId);
        pcs.get(peerId)?.close();
        pcs.delete(peerId);
        incomingCandidates.get(peerId)?.clear();
        incomingCandidates.delete(peerId);
        outgoingCandidates.delete(peerId);
        localDescriptionAnnounced.delete(peerId);
        restartAttempts.delete(peerId);
        restartInFlight.delete(peerId);
        pendingRestarts.delete(peerId);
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
          const display = await navigator.mediaDevices.getDisplayMedia(getScreenShareConstraints());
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

      cameraSwitchControl.current = async (requestedDeviceId) => {
        const activeDeviceId = activeCameraIdRef.current;
        const device = requestedDeviceId
          ? cameraDevicesRef.current.find((item) => item.deviceId === requestedDeviceId)
          : getNextCameraDevice(cameraDevicesRef.current, activeDeviceId);
        const oldTracks = stream?.getVideoTracks() ?? [];
        const oldTrack = oldTracks[0];
        if (!device || !stream || !oldTrack) return;
        setCameraSwitching(true);
        let nextStream: MediaStream | null = null;
        const replacedSenders: RTCRtpSender[] = [];
        try {
          nextStream = await navigator.mediaDevices.getUserMedia(
            getCameraSwitchConstraints(device.deviceId),
          );
          const nextTrack = nextStream.getVideoTracks()[0];
          if (!nextTrack) throw new Error("Selected camera returned no video track");
          nextTrack.enabled = oldTrack.enabled;
          for (const pc of pcs.values()) {
            const sender = pc.getSenders().find((item) => item.track?.kind === "video");
            if (!sender) continue;
            await sender.replaceTrack(nextTrack);
            replacedSenders.push(sender);
          }
          stream = new MediaStream([...stream.getAudioTracks(), nextTrack]);
          setLocal(stream);
          oldTracks.forEach((track) => track.stop());
          if (activeDeviceId && activeDeviceId !== device.deviceId) {
            previousCameraIdRef.current = activeDeviceId;
          }
          activeCameraIdRef.current = device.deviceId;
          setActiveCameraId(device.deviceId);
        } catch (error) {
          console.error("Mesh camera switch failed", error);
          let rollbackFailed = false;
          for (const sender of replacedSenders) {
            try {
              await sender.replaceTrack(oldTrack);
            } catch (rollbackError) {
              rollbackFailed = true;
              console.error("Could not restore a peer camera track", rollbackError);
            }
          }
          nextStream?.getTracks().forEach((track) => track.stop());
          toast.error(
            rollbackFailed
              ? "カメラの切替に失敗しました。通話を再接続してください"
              : getCallMediaErrorMessage(error, "video"),
          );
        } finally {
          setCameraSwitching(false);
        }
      };
      setCameraSwitchReady(true);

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
            await setLocalDescriptionAndSignal(pc, pid, me.display_name, offer);
          }
        }
      });
      ch.on("broadcast", { event: "signal" }, ({ payload }) => {
        if (payload.to !== me.id || typeof payload.from !== "string" || !allowed.has(payload.from))
          return;
        const peerId = payload.from as string;
        const previous = incomingSignalQueues.get(peerId) ?? Promise.resolve();
        const current = previous
          .then(async () => {
            if (closed) return;
            if (payload.iceRestartRequest === true) {
              if (me.id < peerId) requestIceRestart(peerId, payload.forceIceRestart === true);
              return;
            }
            const name = typeof payload.name === "string" ? payload.name : "参加者";
            const pc = getPc(peerId, name);
            if (payload.sdp) {
              await pc.setRemoteDescription(payload.sdp);
              await incomingCandidates.get(peerId)?.flush(pc);
              if (payload.sdp.type === "offer") {
                const ans = await pc.createAnswer();
                await setLocalDescriptionAndSignal(pc, peerId, me.display_name, ans);
              }
            } else if (isIceCandidateInit(payload.candidate)) {
              try {
                await incomingCandidates.get(peerId)?.addOrQueue(pc, payload.candidate);
              } catch {
                /* ignore */
              }
            }
          })
          .catch(() => {
            /* Ignore malformed or stale signaling and keep the queue moving. */
          })
          .finally(() => {
            if (incomingSignalQueues.get(peerId) === current) incomingSignalQueues.delete(peerId);
          });
        incomingSignalQueues.set(peerId, current);
      });
      retryConnections.current = () => {
        for (const peerId of pcs.keys()) requestIceRestart(peerId, true);
      };
      ch.subscribe(async (s) => {
        if (s === "SUBSCRIBED") await ch.track({ name: me.display_name });
      });
    })();

    return () => {
      closed = true;
      clearInterval(statsTimer);
      screenControl.current = null;
      cameraSwitchControl.current = null;
      retryConnections.current = null;
      for (const timer of restartTimers.values()) clearTimeout(timer);
      restartTimers.clear();
      for (const buffer of incomingCandidates.values()) buffer.clear();
      incomingCandidates.clear();
      outgoingCandidates.clear();
      incomingSignalQueues.clear();
      screenStream?.getTracks().forEach((track) => track.stop());
      pcs.forEach((pc) => pc.close());
      stream?.getTracks().forEach((t) => t.stop());
      if (channel) supabase.removeChannel(channel);
    };
  }, [id, navigate, access, transport]);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = screen ?? local;
  }, [local, screen, cam, screenSharing]);

  const list = Object.values(peers);
  const participantPageInfo = getCallParticipantPage(list.length, participantPage);

  useEffect(() => {
    const pageCount = getCallParticipantPage(list.length, participantPage).pageCount;
    if (participantPage >= pageCount) setParticipantPage(pageCount - 1);
  }, [list.length, participantPage]);

  useEffect(() => {
    if (transport !== "sfu" || !sfuRoom.current) return;
    const room = sfuRoom.current;
    const pageIds = new Set(
      Object.values(peers)
        .slice(participantPageInfo.start, participantPageInfo.end)
        .map((peer) => peer.id),
    );
    visibleParticipantIds.current = pageIds;
    for (const participant of room.remoteParticipants.values()) {
      const active = pageIds.has(participant.identity);
      for (const publication of participant.getTrackPublications()) {
        if (!(publication instanceof RemoteTrackPublication)) continue;
        if (publication.kind !== Track.Kind.Video) continue;
        updateCallTrackSubscription(
          publication,
          shouldSubscribeCallTrack("video", active),
          desiredTrackSubscriptions.current,
        );
      }
    }
  }, [participantPageInfo.start, participantPageInfo.end, peers, transport]);

  const toggle = (type: "audio" | "video") => {
    const room = sfuRoom.current;
    if (!localMediaReady) return;
    if (room) {
      const enabled = type === "audio" ? !mic : !cam;
      void applySfuDeviceToggle(type, enabled, room.localParticipant, () => {
        if (type === "audio") setMic(enabled);
        else setCam(enabled);
        // LiveKit restarts the camera with a new track when it is turned back on.
        localPreviewUpdate.current?.();
      });
      return;
    }
    if (transport !== "mesh") return;
    local
      ?.getTracks()
      .filter((t) => t.kind === type)
      .forEach((t) => (t.enabled = !t.enabled));
    if (type === "audio") setMic((v) => !v);
    else setCam((v) => !v);
  };

  const isConnecting =
    transport === "checking" ||
    (transport === "sfu" && !sfuConnected) ||
    list.some((peer) => peer.status === "connecting");
  const isReconnecting = list.some((peer) => peer.status === "reconnecting");
  const hasFailedPeer = list.some((peer) => peer.status === "failed");
  const hasCallConnection = transport === "sfu" && sfuConnected;
  const missingStatsLabel =
    transport === "unavailable"
      ? "SFU未接続"
      : hasCallConnection
        ? "取得できません"
        : "相手の参加後に測定";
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
  const visiblePeers = list.slice(participantPageInfo.start, participantPageInfo.end);
  const tiles = visiblePeers.length + 1;
  const localTile = (
    <Tile
      name="あなた"
      userId={myId}
      avatar={myId ? (faces[myId]?.avatar ?? null) : null}
      initial={myId ? faces[myId]?.name : undefined}
      expandable={kind === "video" && (cam || screenSharing)}
    >
      {kind === "video" && (cam || screenSharing) && (
        <video
          ref={localRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full bg-black ${screenSharing ? "object-contain" : "object-cover -scale-x-100"}`}
        />
      )}
    </Tile>
  );
  return (
    <div
      ref={callStageRef}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-stage px-2 pb-[env(safe-area-inset-bottom)] pt-2 text-stage-foreground sm:px-3 sm:pb-3 sm:pt-3"
    >
      <p className="mb-2 shrink-0 text-sm opacity-80">
        {transport === "checking"
          ? "通話方式を確認しています…"
          : transport === "unavailable"
            ? "SFUに接続できません"
            : transport === "sfu" && !sfuConnected
              ? "SFUに接続しています…"
              : list.length === 0
                ? "相手の参加を待っています…"
                : `${list.length + 1}人が参加中`}
        <span className="ml-2 rounded-full bg-background/20 px-2 py-0.5 text-xs">
          {transport === "sfu"
            ? "SFU中継"
            : transport === "unavailable"
              ? "SFU未接続"
              : "SFU接続確認中"}
        </span>
        {isConnecting && <span className="ml-2">相手に接続中…</span>}
      </p>
      {isReconnecting && !hasFailedPeer && (
        <div
          role="status"
          className="mb-2 shrink-0 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm"
        >
          SFUへ自動で再接続しています。通話が一時的に途切れることがあります。
        </div>
      )}
      {transport === "unavailable" && (
        <div
          role="alert"
          className="mb-2 flex shrink-0 flex-col gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-sm sm:flex-row sm:items-center"
        >
          <span className="flex-1">
            直結方式には切り替えません。LiveKit SFUのサーバー設定
            （LIVEKIT_URL、LIVEKIT_API_KEY、LIVEKIT_API_SECRET）と稼働状態を確認してください。
          </span>
          <Button
            type="button"
            variant="outline"
            className="shrink-0 rounded-full"
            onClick={() => retryConnections.current?.()}
          >
            SFUを再試行
          </Button>
        </div>
      )}
      <div className="mb-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-background/10 px-3 py-2 text-xs">
        <span className="font-semibold">回線状況</span>
        <span>
          往復遅延:{" "}
          {networkStats.roundTripTimeMs === null
            ? missingStatsLabel
            : `${networkStats.roundTripTimeMs} ms`}
        </span>
        <span>
          packet loss:{" "}
          {networkStats.packetLossPercent === null
            ? missingStatsLabel
            : `${networkStats.packetLossPercent}%`}
        </span>
      </div>
      {networkStats.quality === "weak" && (
        <div
          role="status"
          className="mb-2 shrink-0 rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-sm"
        >
          回線が不安定です。Wi-Fiルーターに近づくか、電波の強い場所へ移動し、ほかの大きな通信を控えると改善する場合があります。カメラは端末・回線が対応する範囲で最大2K/30fpsを要求し、受信映像は表示サイズに合わせて品質を調整します。
        </div>
      )}
      {participantPageInfo.pageCount > 1 && (
        <div className="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-xl bg-background/10 px-3 py-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="rounded-full"
            disabled={participantPage === 0}
            onClick={() => setParticipantPage((page) => Math.max(0, page - 1))}
          >
            前の参加者
          </Button>
          <span>
            {participantPage + 1} / {participantPageInfo.pageCount}ページ
          </span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="rounded-full"
            disabled={participantPage + 1 >= participantPageInfo.pageCount}
            onClick={() =>
              setParticipantPage((page) => Math.min(participantPageInfo.pageCount - 1, page + 1))
            }
          >
            次の参加者
          </Button>
        </div>
      )}
      {hasFailedPeer && transport !== "unavailable" && (
        <div
          role="alert"
          className="mb-2 flex shrink-0 flex-col gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-sm sm:flex-row sm:items-center"
        >
          <span className="flex-1">
            SFUとの接続を復旧できませんでした。接続を再試行してください。
          </span>
          <Button
            type="button"
            variant="outline"
            className="shrink-0 rounded-full"
            onClick={() => retryConnections.current?.()}
          >
            SFUを再試行
          </Button>
        </div>
      )}
      {kind === "video" && visiblePeers.length === 1 ? (
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0 flex">
            <Remote
              peer={visiblePeers[0]!}
              video={kind === "video"}
              avatar={faces[visiblePeers[0]!.userId ?? visiblePeers[0]!.id]?.avatar ?? null}
              audioOutputDeviceId={activeSpeakerId}
            />
          </div>
          <div className="absolute right-3 top-3 z-10 aspect-video w-28 overflow-hidden rounded-2xl border border-white/30 shadow-xl sm:w-48">
            {localTile}
          </div>
        </div>
      ) : (
        <div
          className={`grid min-h-0 flex-1 auto-rows-fr gap-2 sm:gap-3 ${tiles >= 4 ? "grid-cols-2 md:grid-cols-3" : tiles >= 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}
        >
          {localTile}
          {visiblePeers.map((p) => (
            <Remote
              key={p.id}
              peer={p}
              video={kind === "video"}
              avatar={faces[p.userId ?? p.id]?.avatar ?? null}
              audioOutputDeviceId={activeSpeakerId}
            />
          ))}
        </div>
      )}
      <div className="mt-2 flex shrink-0 flex-wrap justify-center gap-2 sm:mt-3 sm:gap-3">
        <Button
          size="lg"
          variant="secondary"
          className="h-11 w-11 rounded-full p-0 text-slate-950 dark:text-slate-100 sm:h-10 sm:w-auto sm:px-8"
          onClick={() => toggle("audio")}
          aria-label={mic ? "マイクをオフ" : "マイクをオン"}
          disabled={!localMediaReady}
        >
          {mic ? <Mic /> : <MicOff />}
        </Button>
        {kind === "video" && (
          <Button
            size="lg"
            variant="secondary"
            className="h-11 w-11 rounded-full p-0 text-slate-950 dark:text-slate-100 sm:h-10 sm:w-auto sm:px-8"
            onClick={() => toggle("video")}
            aria-label={cam ? "カメラをオフ" : "カメラをオン"}
            disabled={!localMediaReady || screenSharing}
          >
            {cam ? <Video /> : <VideoOff />}
          </Button>
        )}
        {kind === "video" && cameraDevices.length > 1 && (
          <Button
            size="lg"
            variant="secondary"
            className="h-11 w-11 rounded-full p-0 text-slate-950 dark:text-slate-100 sm:h-10 sm:w-auto sm:px-8"
            onClick={() => void cameraSwitchControl.current?.()}
            aria-label="カメラを切り替え"
            title={
              activeCameraId
                ? (cameraDevices.find((device) => device.deviceId === activeCameraId)?.label ??
                  "カメラを切り替え")
                : "カメラを切り替え"
            }
            disabled={
              !localMediaReady || !cam || screenSharing || cameraSwitching || !cameraSwitchReady
            }
          >
            <SwitchCamera />
          </Button>
        )}
        {kind === "video" && (
          <Button
            size="lg"
            variant="secondary"
            className="h-11 w-11 rounded-full p-0 text-slate-950 dark:text-slate-100 sm:h-10 sm:w-auto sm:px-8"
            onClick={() => void screenControl.current?.()}
            aria-label={screenSharing ? "画面共有を停止" : "画面共有を開始"}
            title={screenSharing ? "画面共有を停止" : "画面共有"}
            disabled={!localMediaReady}
          >
            {screenSharing ? <MonitorOff /> : <MonitorUp />}
          </Button>
        )}
        <Button
          size="lg"
          variant="secondary"
          className="h-11 w-11 rounded-full p-0 text-slate-950 dark:text-slate-100 sm:h-10 sm:w-auto sm:px-8"
          onClick={() => void toggleCallFullscreen()}
          aria-label={callFullscreen ? "全画面表示を終了" : "通話を全画面表示"}
          title={callFullscreen ? "全画面表示を終了" : "通話を全画面表示"}
        >
          {callFullscreen ? <Minimize2 /> : <Maximize2 />}
        </Button>
        <Button
          size="lg"
          variant="secondary"
          className="h-11 w-11 rounded-full p-0 text-slate-950 dark:text-slate-100 sm:h-10 sm:w-auto sm:px-8"
          onClick={() => setSettingsOpen(true)}
          aria-label="通話設定"
          title="通話設定"
        >
          <Settings2 />
        </Button>
        <Button
          size="lg"
          variant="destructive"
          className="h-11 w-11 rounded-full p-0 sm:h-10 sm:w-auto sm:px-8"
          onClick={() => navigate({ to: "/chats" })}
          aria-label="退出"
          title="退出"
        >
          <PhoneOff />
          <span className="hidden sm:inline">退出</span>
        </Button>
      </div>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-1.5rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>通話設定</DialogTitle>
            <DialogDescription>
              通話で使用するカメラ・マイク・スピーカーを選択します。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {kind === "video" && (
              <div className="space-y-2">
                <label className="text-sm font-medium">カメラ</label>
                <Select
                  {...(activeCameraId ? { value: activeCameraId } : {})}
                  onValueChange={(deviceId) => void switchCallDevice("videoinput", deviceId)}
                  disabled={!localMediaReady || cameraDevices.length === 0}
                >
                  <SelectTrigger aria-label="カメラ">
                    <SelectValue placeholder="カメラを選択" />
                  </SelectTrigger>
                  <SelectContent>
                    {cameraDevices.map((device, index) => (
                      <SelectItem key={device.deviceId} value={device.deviceId}>
                        {device.label || `カメラ ${index + 1}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">マイク</label>
              <Select
                {...(activeMicrophoneId ? { value: activeMicrophoneId } : {})}
                onValueChange={(deviceId) => void switchCallDevice("audioinput", deviceId)}
                disabled={!localMediaReady || microphoneDevices.length === 0}
              >
                <SelectTrigger aria-label="マイク">
                  <SelectValue placeholder="マイクを選択" />
                </SelectTrigger>
                <SelectContent>
                  {microphoneDevices.map((device, index) => (
                    <SelectItem key={device.deviceId} value={device.deviceId}>
                      {device.label || `マイク ${index + 1}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {audioOutputSupported && (
              <div className="space-y-2">
                <label className="text-sm font-medium">スピーカー</label>
                <Select
                  {...(activeSpeakerId ? { value: activeSpeakerId } : {})}
                  onValueChange={(deviceId) => void switchCallSpeaker(deviceId)}
                  disabled={!localMediaReady || speakerDevices.length === 0}
                >
                  <SelectTrigger aria-label="スピーカー">
                    <SelectValue placeholder="スピーカーを選択" />
                  </SelectTrigger>
                  <SelectContent>
                    {speakerDevices.map((device, index) => (
                      <SelectItem key={device.deviceId} value={device.deviceId}>
                        {device.label ||
                          (device.deviceId === "default" ? "既定" : `スピーカー ${index + 1}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Tile({
  name,
  children,
  userId,
  avatar,
  initial,
  expandable = false,
}: {
  name: string;
  children?: React.ReactNode;
  userId?: string | null;
  avatar: string | null;
  initial?: string | undefined;
  expandable?: boolean;
}) {
  const tileRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const syncFullscreen = () => setFullscreen(document.fullscreenElement === tileRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  async function toggleFullscreen() {
    const tile = tileRef.current;
    if (!tile) return;
    try {
      if (document.fullscreenElement === tile) await document.exitFullscreen();
      else await tile.requestFullscreen();
    } catch {
      // Keep the in-call layout usable when fullscreen is unavailable or denied.
    }
  }

  return (
    <div
      ref={tileRef}
      className="relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden rounded-2xl bg-black/35"
    >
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
      {expandable && (
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={fullscreen ? "大画面表示を終了" : "大画面で表示"}
          title={fullscreen ? "大画面表示を終了" : "大画面で表示"}
          className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-background/80 text-foreground shadow hover:bg-background"
        >
          {fullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
        </button>
      )}
    </div>
  );
}

function Remote({
  peer,
  video,
  avatar,
  audioOutputDeviceId,
}: {
  peer: CallPeer;
  video: boolean;
  avatar: string | null;
  audioOutputDeviceId: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const hasAudio = (peer.stream?.getAudioTracks().length ?? 0) > 0;
  const hasVideo = video && (peer.stream?.getVideoTracks().length ?? 0) > 0;
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = peer.stream
        ? new MediaStream(peer.stream.getVideoTracks())
        : null;
    }
    if (audioRef.current) {
      audioRef.current.srcObject = peer.stream
        ? new MediaStream(peer.stream.getAudioTracks())
        : null;
    }
  }, [peer.stream, hasVideo, hasAudio]);
  useEffect(() => {
    if (!audioOutputDeviceId) return;
    void setCallAudioOutput(audioRef.current, audioOutputDeviceId).catch((error) => {
      console.error("Could not apply call audio output", error);
    });
  }, [audioOutputDeviceId, peer.stream]);
  const statusLabel =
    peer.status === "connecting"
      ? "接続中"
      : peer.status === "reconnecting"
        ? "再接続中"
        : peer.status === "failed"
          ? "接続失敗"
          : null;
  return (
    <Tile name={peer.name} avatar={avatar} userId={peer.userId ?? peer.id} expandable={hasVideo}>
      {statusLabel && (
        <span className="absolute left-2 top-2 rounded-full bg-background/85 px-2.5 py-1 text-xs text-foreground shadow-sm">
          {statusLabel}
        </span>
      )}
      {hasAudio && peer.stream && <audio ref={audioRef} autoPlay />}
      {hasVideo && peer.stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full bg-black object-cover"
        />
      ) : (
        <>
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
