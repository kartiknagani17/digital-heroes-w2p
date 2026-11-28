import { getSession } from "@/lib/auth";
import { HeaderBar } from "./header-bar";

export async function SiteHeader() {
  const { profile } = await getSession();
  return <HeaderBar user={profile ? { name: profile.full_name?.split(" ")[0] || "Account", isAdmin: profile.role === "admin" } : null} />;
}
