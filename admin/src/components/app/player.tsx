import { Avatar } from "@/components/ui/avatar";
import { playerHash } from "@/lib/route";

export function PlayerLink({ p }: { p: { user_id: string | null; install_id?: string | null; name: string | null; handle: string | null; avatar: string | null } }) {
  const anon = !p.user_id, name = anon ? "Anonymous" : p.name || p.handle || "Player";
  return (
    <a href={playerHash(p)} className="inline-flex max-w-56 items-center gap-2 align-middle hover:underline">
      <Avatar size={24} name={name} src={p.avatar ?? undefined} seed={p.user_id ?? p.install_id ?? undefined} aria-hidden="true" />
      <span className="truncate"><b className="font-medium">{name}</b>{" "}<span className="text-muted">{anon ? `device ${p.install_id?.slice(0, 8)}` : p.handle && `@${p.handle}`}</span></span>
    </a>
  );
}
