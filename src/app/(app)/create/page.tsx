import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CreateForm } from "./create-form";

export default async function CreatePage() {
  const user = await getCurrentUser();
  if (user.user_role !== "store_manager") redirect("/");
  const supabase = await createClient();
  const { data: employees } = await supabase.from("employee").select("employee_id, full_name").eq("active", true).order("full_name");
  const { data: claims } = await supabase.auth.getClaims();
  return <CreateForm employees={employees ?? []} uploadFolder={`uploads/${claims?.claims?.sub}`} />;
}
