import { createClient } from "npm:@supabase/supabase-js@2.49.8";
import { createMonitorAdminHandler } from "./handler.js";
const url=Deno.env.get("SUPABASE_URL");
const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if(!url||!serviceKey)throw new Error("Missing server configuration");
const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
Deno.serve(createMonitorAdminHandler(admin));
