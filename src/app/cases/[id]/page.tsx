import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseStudy } from "@/components/cases/CaseStudy";
import { CASES, getCase } from "@/lib/cases";

export function generateStaticParams() {
  return CASES.map((c) => ({ id: c.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const c = getCase(id);
  return { title: c ? `${c.title} (${c.year})` : "Real attack" };
}

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!getCase(id)) notFound();
  return (
    <main>
      <CaseStudy key={id} id={id} />
    </main>
  );
}
