import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

/** Public entry pages resume persisted sessions; the managed gate still verifies access. */
export function useResumeSession(skip = false) {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(!skip);
  useEffect(() => {
    if (skip) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        if (data.session) {
          void navigate({ to: "/chats", search: {}, replace: true });
        } else {
          setChecking(false);
        }
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [navigate, skip]);
  return checking;
}
