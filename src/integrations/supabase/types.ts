export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      account_reports: {
        Row: {
          created_at: string;
          details: string;
          id: string;
          reason: string;
          reporter_id: string;
          resolution: string;
          resolved_at: string | null;
          status: string;
          target_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: string;
          id?: string;
          reason: string;
          reporter_id: string;
          resolution?: string;
          resolved_at?: string | null;
          status?: string;
          target_id: string;
        };
        Update: {
          created_at?: string;
          details?: string;
          id?: string;
          reason?: string;
          reporter_id?: string;
          resolution?: string;
          resolved_at?: string | null;
          status?: string;
          target_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "account_reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "account_reports_target_id_fkey";
            columns: ["target_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_settings: {
        Row: {
          change_hash: string;
          change_salt: string;
          entry_code: string;
          id: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          change_hash: string;
          change_salt: string;
          entry_code: string;
          id?: boolean;
          updated_at?: string;
        };
        Update: {
          change_hash?: string;
          change_salt?: string;
          entry_code?: string;
          id?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
          id?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
          id?: string;
        };
        Relationships: [];
      };
      call_invites: {
        Row: {
          call_id: string;
          created_at: string;
          id: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          call_id: string;
          created_at?: string;
          id?: string;
          status?: string;
          user_id: string;
        };
        Update: {
          call_id?: string;
          created_at?: string;
          id?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "call_invites_call_id_fkey";
            columns: ["call_id"];
            isOneToOne: false;
            referencedRelation: "calls";
            referencedColumns: ["id"];
          },
        ];
      };
      call_pass_attempts: {
        Row: {
          call_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          call_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          call_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      call_passcodes: {
        Row: {
          call_id: string;
          passcode_hash: string;
        };
        ComputedFields: never;
        Insert: {
          call_id: string;
          passcode_hash: string;
        };
        Update: {
          call_id?: string;
          passcode_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "call_passcodes_call_id_fkey";
            columns: ["call_id"];
            isOneToOne: true;
            referencedRelation: "calls";
            referencedColumns: ["id"];
          },
        ];
      };
      call_passes: {
        Row: {
          call_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          call_id: string;
          user_id: string;
        };
        Update: {
          call_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "call_passes_call_id_fkey";
            columns: ["call_id"];
            isOneToOne: false;
            referencedRelation: "calls";
            referencedColumns: ["id"];
          },
        ];
      };
      calls: {
        Row: {
          created_at: string;
          host_id: string;
          id: string;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          host_id: string;
          id?: string;
          kind?: string;
        };
        Update: {
          created_at?: string;
          host_id?: string;
          id?: string;
          kind?: string;
        };
        Relationships: [];
      };
      chat_groups: {
        Row: {
          created_at: string;
          created_by: string;
          group_code: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          group_code?: string;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          group_code?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      chat_pins: {
        Row: {
          created_at: string;
          kind: string;
          target_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kind: string;
          target_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          kind?: string;
          target_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      friend_mutes: {
        Row: {
          created_at: string;
          friend_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          friend_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          friend_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      friend_request_attempts: {
        Row: {
          created_at: string;
          id: string;
          success: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          success?: boolean;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          success?: boolean;
          user_id?: string;
        };
        Relationships: [];
      };
      friend_requests: {
        Row: {
          created_at: string;
          id: string;
          receiver_id: string;
          sender_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          receiver_id: string;
          sender_id: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          receiver_id?: string;
          sender_id?: string;
          status?: string;
        };
        Relationships: [];
      };
      group_invites: {
        Row: {
          created_at: string;
          group_id: string;
          id: string;
          invitee_id: string;
          inviter_id: string;
          responded_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          group_id: string;
          id?: string;
          invitee_id: string;
          inviter_id: string;
          responded_at?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          group_id?: string;
          id?: string;
          invitee_id?: string;
          inviter_id?: string;
          responded_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_invites_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "chat_groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_invites_invitee_id_fkey";
            columns: ["invitee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_invites_inviter_id_fkey";
            columns: ["inviter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_join_requests: {
        Row: {
          created_at: string;
          group_id: string;
          id: string;
          requester_id: string;
          reviewed_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          group_id: string;
          id?: string;
          requester_id: string;
          reviewed_at?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          group_id?: string;
          id?: string;
          requester_id?: string;
          reviewed_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_join_requests_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "chat_groups";
            referencedColumns: ["id"];
          },
        ];
      };
      group_members: {
        Row: {
          added_by: string | null;
          group_id: string;
          joined_at: string;
          last_read_at: string;
          muted: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_by?: string | null;
          group_id: string;
          joined_at?: string;
          last_read_at?: string;
          muted?: boolean;
          user_id: string;
        };
        Update: {
          added_by?: string | null;
          group_id?: string;
          joined_at?: string;
          last_read_at?: string;
          muted?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "chat_groups";
            referencedColumns: ["id"];
          },
        ];
      };
      group_message_reads: {
        Row: {
          group_id: string;
          message_id: string;
          read_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          group_id: string;
          message_id: string;
          read_at?: string | null;
          user_id: string;
        };
        Update: {
          group_id?: string;
          message_id?: string;
          read_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_message_reads_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "chat_groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_message_reads_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "group_messages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_message_reads_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_messages: {
        Row: {
          body: string;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          file_name: string | null;
          file_size: number | null;
          file_type: string | null;
          group_id: string;
          id: string;
          image_path: string | null;
          reply_to_id: string | null;
          sender_id: string;
          video_duration: number | null;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          file_type?: string | null;
          group_id: string;
          id?: string;
          image_path?: string | null;
          reply_to_id?: string | null;
          sender_id: string;
          video_duration?: number | null;
        };
        Update: {
          body?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          file_type?: string | null;
          group_id?: string;
          id?: string;
          image_path?: string | null;
          reply_to_id?: string | null;
          sender_id?: string;
          video_duration?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "group_messages_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "chat_groups";
            referencedColumns: ["id"];
          },
        ];
      };
      message_reactions: {
        Row: {
          created_at: string;
          emoji: string;
          group_message_id: string | null;
          id: string;
          message_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          emoji: string;
          group_message_id?: string | null;
          id?: string;
          message_id?: string | null;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          emoji?: string;
          group_message_id?: string | null;
          id?: string;
          message_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "message_reactions_group_message_id_fkey";
            columns: ["group_message_id"];
            isOneToOne: false;
            referencedRelation: "group_messages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "message_reactions_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          body: string;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          file_name: string | null;
          file_size: number | null;
          file_type: string | null;
          id: string;
          image_path: string | null;
          read_at: string | null;
          receiver_id: string;
          reply_to_id: string | null;
          sender_id: string;
          video_duration: number | null;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          file_type?: string | null;
          id?: string;
          image_path?: string | null;
          read_at?: string | null;
          receiver_id: string;
          reply_to_id?: string | null;
          sender_id: string;
          video_duration?: number | null;
        };
        Update: {
          body?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          file_type?: string | null;
          id?: string;
          image_path?: string | null;
          read_at?: string | null;
          receiver_id?: string;
          reply_to_id?: string | null;
          sender_id?: string;
          video_duration?: number | null;
        };
        Relationships: [];
      };
      notification_settings: {
        Row: {
          calls: boolean;
          friend_requests: boolean;
          hide_content: boolean;
          messages: boolean;
          ringtone: boolean;
          quiet_hours_days: number[];
          quiet_hours_enabled: boolean;
          quiet_hours_end: string;
          quiet_hours_start: string;
          quiet_hours_timezone: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          calls?: boolean;
          friend_requests?: boolean;
          hide_content?: boolean;
          messages?: boolean;
          ringtone?: boolean;
          quiet_hours_days?: number[];
          quiet_hours_enabled?: boolean;
          quiet_hours_end?: string;
          quiet_hours_start?: string;
          quiet_hours_timezone?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          calls?: boolean;
          friend_requests?: boolean;
          hide_content?: boolean;
          messages?: boolean;
          ringtone?: boolean;
          quiet_hours_days?: number[];
          quiet_hours_enabled?: boolean;
          quiet_hours_end?: string;
          quiet_hours_start?: string;
          quiet_hours_timezone?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      online_sessions: {
        Row: {
          expires_at: string;
          session_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          expires_at: string;
          session_id: string;
          user_id: string;
        };
        Update: {
          expires_at?: string;
          session_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "online_sessions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          display_name: string;
          friend_code: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          display_name?: string;
          friend_code: string;
          id: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          display_name?: string;
          friend_code?: string;
          id?: string;
        };
        Relationships: [];
      };
      push_device_status: {
        Row: {
          consecutive_failures: number;
          last_error_at: string | null;
          last_error_status: number | null;
          last_success_at: string | null;
          subscription_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          consecutive_failures?: number;
          last_error_at?: string | null;
          last_error_status?: number | null;
          last_success_at?: string | null;
          subscription_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          consecutive_failures?: number;
          last_error_at?: string | null;
          last_error_status?: number | null;
          last_success_at?: string | null;
          subscription_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      push_sent: {
        Row: {
          created_at: string;
          key: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          key: string;
        };
        Update: {
          created_at?: string;
          key?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          p256dh: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          p256dh: string;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          p256dh?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      scheduled_messages: {
        Row: {
          attempts: number;
          body: string;
          created_at: string;
          failed_at: string | null;
          id: string;
          last_error: string | null;
          receiver_id: string;
          send_at: string;
          sender_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          body: string;
          created_at?: string;
          failed_at?: string | null;
          id?: string;
          last_error?: string | null;
          receiver_id: string;
          send_at: string;
          sender_id: string;
        };
        Update: {
          attempts?: number;
          body?: string;
          created_at?: string;
          failed_at?: string | null;
          id?: string;
          last_error?: string | null;
          receiver_id?: string;
          send_at?: string;
          sender_id?: string;
        };
        Relationships: [];
      };
      user_activity: {
        Row: {
          last_seen_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          last_seen_at?: string;
          user_id: string;
        };
        Update: {
          last_seen_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_group_members: {
        Args: { _members: string[]; g: string };
        Returns: number;
      };
      are_friends: { Args: { a: string; b: string }; Returns: boolean };
      call_access: { Args: { c: string }; Returns: string };
      call_participants: { Args: { c: string }; Returns: string[] };
      cancel_group_invite: { Args: { _invite: string }; Returns: undefined };
      clean_group_name: { Args: { n: string }; Returns: string };
      create_group: {
        Args: { _members: string[]; _name: string };
        Returns: string;
      };
      delete_account_data: { Args: { _user: string }; Returns: string[] };
      delete_my_group_message: { Args: { m: string }; Returns: string };
      delete_my_message: { Args: { m: string }; Returns: string };
      deliver_scheduled_messages: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      edit_chat_message: {
        Args: { _body: string; _id: string; _kind: string };
        Returns: undefined;
      };
      record_push_failure: {
        Args: { _error_status: number | null; _subscription_id: string; _user_id: string };
        Returns: number;
      };
      record_push_success: {
        Args: { _subscription_id: string; _user_id: string };
        Returns: undefined;
      };
      get_friends_last_sign_in: {
        Args: Record<PropertyKey, never>;
        Returns: {
          friend_id: string;
          last_sign_in_at: string;
        }[];
      };
      get_group_join_requests: {
        Args: { g: string };
        Returns: {
          created_at: string;
          request_id: string;
          requester_avatar: string;
          requester_id: string;
          requester_name: string;
        }[];
      };
      get_group_pending_invites: {
        Args: { g: string };
        Returns: {
          created_at: string;
          invite_id: string;
          invitee_avatar: string;
          invitee_id: string;
          invitee_name: string;
          inviter_id: string;
        }[];
      };
      get_my_group_invites: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          group_id: string;
          group_name: string;
          invite_id: string;
          inviter_avatar: string;
          inviter_id: string;
          inviter_name: string;
          member_count: number;
        }[];
      };
      get_online_friends: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      group_path_member: { Args: { path: string }; Returns: boolean };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      invite_group_members: {
        Args: { _members: string[]; g: string };
        Returns: number;
      };
      is_blocked: { Args: { a: string; b: string }; Returns: boolean };
      is_call_host: { Args: { c: string }; Returns: boolean };
      is_group_member: { Args: { g: string; u: string }; Returns: boolean };
      is_related: { Args: { a: string; b: string }; Returns: boolean };
      kick_group_member: {
        Args: { g: string; target: string };
        Returns: undefined;
      };
      leave_group: { Args: { g: string }; Returns: undefined };
      make_group_code: { Args: Record<PropertyKey, never>; Returns: string };
      mark_group_read: { Args: { g: string }; Returns: undefined };
      mark_read: { Args: { friend: string }; Returns: undefined };
      rename_group: { Args: { _name: string; g: string }; Returns: undefined };
      request_group_join: { Args: { _code: string }; Returns: string };
      resolve_account_report: {
        Args: { _report: string; _resolution: string; _status: string };
        Returns: undefined;
      };
      respond_group_invite: {
        Args: { _accept: boolean; _invite: string };
        Returns: string;
      };
      respond_group_join_request: {
        Args: { _accept: boolean; _request: string };
        Returns: string;
      };
      save_push_subscription: {
        Args: { _auth: string; _endpoint: string; _p256dh: string };
        Returns: undefined;
      };
      send_friend_request: { Args: { code: string }; Returns: string };
      send_friend_request_to_member: {
        Args: { target: string };
        Returns: string;
      };
      set_call_passcode: { Args: { c: string; pw: string }; Returns: undefined };
      set_group_muted: { Args: { g: string; m: boolean }; Returns: undefined };
      set_online_session: {
        Args: { _online: boolean; _session: string };
        Returns: undefined;
      };
      shares_group: { Args: { a: string; b: string }; Returns: boolean };
      submit_account_report: {
        Args: { _details: string; _reason: string; _target: string };
        Returns: string;
      };
      touch_last_seen: { Args: Record<PropertyKey, never>; Returns: undefined };
      validate_chat_media: {
        Args: { _duration: number; _size: number; _type: string };
        Returns: undefined;
      };
      verify_call_passcode: {
        Args: { c: string; pw: string };
        Returns: boolean;
      };
    };
    Enums: {
      app_role: "admin" | "moderator" | "user";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const;
