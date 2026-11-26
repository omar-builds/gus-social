import Link from "next/link";
import { getCurrentUser, ROLE_LABEL, type Role } from "@/lib/auth";
import { signOut } from "../login/actions";

// Navigation per role (BR-11). Screens that don't exist yet are listed but marked "soon" until their step.
const NAV: { href: string; label: string; roles: Role[]; ready: boolean }[] = [
  { href: "/", label: "Home", roles: ["store_manager", "corporate_reviewer", "system_admin"], ready: true },
  { href: "/create", label: "Create", roles: ["store_manager"], ready: true },
  { href: "/approvals", label: "Approvals", roles: ["store_manager", "corporate_reviewer"], ready: false },
  { href: "/publish", label: "Publish", roles: ["store_manager"], ready: false },
  { href: "/ads", label: "Paid Ads", roles: ["store_manager", "corporate_reviewer"], ready: false },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  return (
    <>
      <header className="border-b border-stone-300 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="text-lg font-bold">Gus&apos;s Kennesaw · Social</Link>
          <nav className="flex flex-wrap gap-1">
            {NAV.filter((n) => n.roles.includes(user.user_role)).map((n) =>
              n.ready ? (
                <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-stone-100">{n.label}</Link>
              ) : (
                <span key={n.href} className="rounded-md px-3 py-2 text-sm text-stone-400" title="Built in a later step">{n.label} · soon</span>
              ),
            )}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-stone-600">{user.full_name} · {ROLE_LABEL[user.user_role]}</span>
            <form action={signOut}>
              <button className="rounded-md border border-stone-400 px-3 py-1.5 font-semibold hover:bg-stone-100">Log out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}
