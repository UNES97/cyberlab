import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Lab, type LabMode } from "@/components/lab/Lab";
import { LIBRARY } from "@/lib/sim/library";

const MODES: LabMode[] = ["observe", "experiment", "defend", "compare", "check"];

export function generateStaticParams() {
  return LIBRARY.filter((l) => l.available).map((l) => ({ id: l.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const entry = LIBRARY.find((l) => l.id === id);
  return { title: entry ? `${entry.title} lab` : "Lab" };
}

export default async function LabPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mode?: string }> }) {
  const { id } = await params;
  const { mode } = await searchParams;
  const entry = LIBRARY.find((l) => l.id === id);
  if (!entry || !entry.available) notFound();
  const initialMode = MODES.includes(mode as LabMode) ? (mode as LabMode) : undefined;
  return (
    <main>
      <Lab key={id} id={id} initialMode={initialMode} />
    </main>
  );
}
