"use client";

import Link from "next/link";
import { Archive, Bell, Clock, MonitorSmartphone, PlayCircle, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MediaTimeline } from "@/components/media/media-timeline";

const UPDATES = { kind: "all", sort: "added" } as const;
const FAVOURITES = { starred: true, kind: "all" } as const;
const SCREENSHOTS = { screenshots: true } as const;
const VIDEOS = { videos: true } as const;
const RECENT = { sort: "added" } as const;
const ARCHIVE = { archived: "only" } as const;

/** Everything added recently, grouped by the day it was uploaded. */
export function UpdatesView() {
  return (
    <MediaTimeline
      title="Updates"
      filter={UPDATES}
      empty={{
        icon: <Bell />,
        title: "Nothing new yet",
        body: "Everything you upload shows up here, newest first, grouped by the day it was added.",
        action: (
          <Button nativeButton={false} render={<Link href="/files" />}>
            Upload in Files
          </Button>
        ),
      }}
    />
  );
}

export function FavouritesView() {
  return (
    <MediaTimeline
      title="Favourites"
      filter={FAVOURITES}
      empty={{
        icon: <Star />,
        title: "No favourites yet",
        body: "Select photos and tap Favourite, or star files in Files. They'll be collected here.",
      }}
    />
  );
}

export function ScreenshotsView() {
  return (
    <MediaTimeline
      title="Screenshots and recordings"
      filter={SCREENSHOTS}
      empty={{
        icon: <MonitorSmartphone />,
        title: "No screenshots or screen recordings",
        body: "Images and videos whose names start like “Screenshot” or “Screen Recording” are gathered here automatically.",
      }}
    />
  );
}

export function VideosView() {
  return (
    <MediaTimeline
      title="Videos"
      filter={VIDEOS}
      empty={{ icon: <PlayCircle />, title: "No videos yet", body: "Videos you upload, from any folder, are collected here." }}
    />
  );
}

/** Photos and videos in the order they were uploaded (Updates also includes documents). */
export function RecentlyAddedView() {
  return (
    <MediaTimeline
      title="Recently added"
      filter={RECENT}
      empty={{ icon: <Clock />, title: "Nothing added yet", body: "Photos and videos show up here in the order you upload them." }}
    />
  );
}

export function ArchiveView() {
  return (
    <MediaTimeline
      title="Archive"
      filter={ARCHIVE}
      empty={{
        icon: <Archive />,
        title: "Archive is empty",
        body: "Archive photos you want to keep but not see on your Photos timeline. They stay in albums, Favourites, People and Places.",
      }}
    />
  );
}
