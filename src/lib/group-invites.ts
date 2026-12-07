import { supabase } from "@/integrations/supabase/client";

export type GroupInvite = {
  invite_id: string;
  group_id: string;
  group_name: string;
  inviter_id: string;
  inviter_name: string;
  inviter_avatar: string | null;
  member_count: number;
  created_at: string;
};

export type PendingGroupInvite = {
  invite_id: string;
  invitee_id: string;
  invitee_name: string;
  invitee_avatar: string | null;
  inviter_id: string;
  created_at: string;
};

export type GroupJoinRequest = {
  request_id: string;
  requester_id: string;
  requester_name: string;
  requester_avatar: string | null;
  created_at: string;
};

/**
 * The generated Database type only knows the functions that existed when it was
 * generated. These RPCs are added by supabase/group_invites.sql, so this small
 * wrapper keeps the new calls in one place without touching the generated file.
 */
type RpcResult = { data: unknown; error: { message: string } | null };
type UntypedClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<RpcResult>;
};
const db = supabase as unknown as UntypedClient;

export async function getMyGroupInvites(): Promise<GroupInvite[]> {
  const { data, error } = await db.rpc("get_my_group_invites");
  if (error) throw new Error(error.message);
  return (data ?? []) as GroupInvite[];
}

export async function getGroupPendingInvites(groupId: string): Promise<PendingGroupInvite[]> {
  const { data, error } = await db.rpc("get_group_pending_invites", { g: groupId });
  if (error) throw new Error(error.message);
  return (data ?? []) as PendingGroupInvite[];
}

export async function inviteGroupMembers(groupId: string, memberIds: string[]): Promise<number> {
  const { data, error } = await db.rpc("invite_group_members", { g: groupId, _members: memberIds });
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

export async function respondGroupInvite(
  inviteId: string,
  accept: boolean,
): Promise<string | null> {
  const { data, error } = await db.rpc("respond_group_invite", {
    _invite: inviteId,
    _accept: accept,
  });
  if (error) throw new Error(error.message);
  return typeof data === "string" ? data : null;
}

export async function cancelGroupInvite(inviteId: string): Promise<void> {
  const { error } = await db.rpc("cancel_group_invite", { _invite: inviteId });
  if (error) throw new Error(error.message);
}

export async function requestGroupJoin(code: string): Promise<string> {
  const { data, error } = await db.rpc("request_group_join", { _code: code });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function getGroupJoinRequests(groupId: string): Promise<GroupJoinRequest[]> {
  const { data, error } = await db.rpc("get_group_join_requests", { g: groupId });
  if (error) throw new Error(error.message);
  return (data ?? []) as GroupJoinRequest[];
}

export async function respondGroupJoinRequest(requestId: string, accept: boolean): Promise<string> {
  const { data, error } = await db.rpc("respond_group_join_request", {
    _request: requestId,
    _accept: accept,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function kickGroupMember(groupId: string, userId: string): Promise<void> {
  const { error } = await db.rpc("kick_group_member", { g: groupId, target: userId });
  if (error) throw new Error(error.message);
}
