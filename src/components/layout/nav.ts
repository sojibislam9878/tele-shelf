import { Archive, Bell, Clock, FileText, FolderSync, PlayCircle, Trash2, FolderClosed, Heart, Images, LibraryBig, LockKeyhole, MapPin, MonitorSmartphone, Settings, ShieldCheck, Star, UsersRound } from "lucide-react";

export type NavItem = { href: string; label: string; icon: typeof Images };

export const MAIN_NAV: NavItem[] = [
  { href: "/photos", label: "Photos", icon: Images },
  { href: "/updates", label: "Updates", icon: Bell },
];

export const COLLECTIONS_NAV: NavItem[] = [
  { href: "/albums", label: "Albums", icon: LibraryBig },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/screenshots", label: "Screenshots and recordings", icon: MonitorSmartphone },
  { href: "/favourites", label: "Favourites", icon: Star },
  { href: "/people", label: "People", icon: UsersRound },
  { href: "/places", label: "Places", icon: MapPin },
  { href: "/videos", label: "Videos", icon: PlayCircle },
  { href: "/recent", label: "Recently added", icon: Clock },
  { href: "/archive", label: "Archive", icon: Archive },
  { href: "/vault", label: "Locked Folder", icon: LockKeyhole },
  { href: "/bin", label: "Bin", icon: Trash2 },
];

export const STORAGE_NAV: NavItem[] = [
  { href: "/files", label: "Files", icon: FolderClosed },
  { href: "/backup", label: "Backup", icon: FolderSync },
];

export const SETTINGS_NAV: NavItem = { href: "/settings", label: "Settings", icon: Settings };

/** Owners and admins only. */
export const ADMIN_NAV: NavItem = { href: "/admin", label: "Admin", icon: ShieldCheck };

/** Mobile bottom bar: Collections is a hub page for everything in COLLECTIONS_NAV (+ Updates). */
export const MOBILE_NAV: (NavItem & { matches?: string[] })[] = [
  { href: "/photos", label: "Photos", icon: Images },
  {
    href: "/collections",
    label: "Collections",
    icon: Heart,
    matches: ["/updates", ...COLLECTIONS_NAV.map((n) => n.href)],
  },
  ...STORAGE_NAV, // Files, Backup (phone backup in the Android app)
  SETTINGS_NAV,
];
