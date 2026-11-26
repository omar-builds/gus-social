import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/database.types";

export type AppUser = Pick<Tables<"app_user">, "user_id" | "full_name" | "user_role" | "email">;
export type Role = AppUser["user_role"];

// The signed-in person's app profile, or a redirect to /login. Call at the top of every page and action.
export async function getCurrentUser(): Promise<AppUser> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const authId = claims?.claims?.sub;
  if (!authId) redirect("/login");
  const { data: user } = await supabase
    .from("app_user")
    .select("user_id, full_name, user_role, email")
    .eq("auth_user_id", authId)
    .single();
  if (!user) redirect("/login?error=no-profile");
  return user;
}

// Throws for the wrong role (BR-11). Use inside Server Actions, where a redirect would hide the problem.
export async function requireRole(...roles: Role[]): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!roles.includes(user.user_role)) throw new Error(`This action needs the ${roles.join(" or ")} role.`);
  return user;
}

export const ROLE_LABEL: Record<Role, string> = {
  store_manager: "Store Manager",
  corporate_reviewer: "Corporate Reviewer",
  system_admin: "System Admin",
};
