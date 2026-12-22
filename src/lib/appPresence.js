import { supabase } from "./supabaseClient.js";
import { timedQuery } from "./resilience.js";

export async function heartbeatAppPresence(path = "/", visible = true) {
  const { error } = await timedQuery(supabase.rpc("app_presence_heartbeat", {
    p_path: String(path || "/").slice(0, 240),
    p_visible: Boolean(visible),
  }), 7000);
  if (error) throw error;
}

export async function setAppPresenceOffline() {
  const { error } = await timedQuery(supabase.rpc("app_presence_set_offline"), 3000);
  if (error) throw error;
}
