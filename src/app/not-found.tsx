import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-[70vh] place-items-center px-6 text-center">
      <div>
        <div className="tabular-nums text-xs uppercase tracking-[0.2em] text-fg-subtle">404 · route not found</div>
        <h1 className="mt-3 text-3xl font-semibold text-fg">This node isn&apos;t on the network.</h1>
        <p className="mt-3 text-fg-muted">The page you asked for doesn&apos;t exist — or that lab is still in development.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button href="/library" variant="primary">Attack Library</Button>
          <Button href="/docs">Documentation</Button>
        </div>
      </div>
    </main>
  );
}
