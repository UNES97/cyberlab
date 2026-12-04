"use client";

import dynamic from "next/dynamic";
import type { NetworkSceneProps } from "./NetworkScene";

/** Client-only 3D scene, code-split so pages render instantly. */
const NetworkScene = dynamic(() => import("./NetworkScene"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 grid place-items-center">
      <div className="flex items-center gap-2 tabular-nums text-xs text-fg-subtle">
        <span className="size-1.5 animate-pulse rounded-full bg-signal" /> initialising scene
      </div>
    </div>
  ),
});

export default function Scene(props: NetworkSceneProps) {
  return <NetworkScene {...props} />;
}
export type { NetworkSceneProps, SceneState } from "./NetworkScene";
