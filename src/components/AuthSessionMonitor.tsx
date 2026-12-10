import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function AuthSessionMonitor() {
  const navigate = useNavigate();
  const redirecting = useRef(false);

  useEffect(() => {
    const redirectToAuth = (reason: "expired" | "signed_out") => {
      if (redirecting.current) return;
      redirecting.current = true;
      toast.error(
        reason === "expired"
          ? "ログインの有効期限が切れました。もう一度ログインしてください。"
          : "ログアウトされたため、もう一度ログインしてください。",
      );
      void navigate({ to: "/auth", search: { reason }, replace: true });
    };
    const check = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session) redirectToAuth("expired");
    };
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session)
        redirectToAuth(event === "SIGNED_OUT" ? "signed_out" : "expired");
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      listener.subscription.unsubscribe();
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [navigate]);

  return null;
}
