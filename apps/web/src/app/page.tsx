
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import Link from "next/link";
import { Network } from "lucide-react";
import { ArrowLeftRight } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

async function InfrastructureStatus() {
  let health = {
    status: "offline",
    services: { database: "unknown", redis: "unknown" },
  };

  try {
    const response = await fetch(`${API_URL}/health`, { cache: "no-store" });
    if (!response.ok) throw new Error("API unavailable");
    health = await response.json();
  } catch {}

  const services = [
    { name: "API", status: health.status },
    { name: "PostgreSQL", status: health.services.database },
    { name: "Redis", status: health.services.redis },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {services.map((service) => (
        <Card key={service.name} className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="text-sm text-zinc-400">
              {service.name}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="outline" className="border-zinc-700 text-zinc-200">
  {service.status}
</Badge>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen bg-zinc-950 p-8 text-white">
      <header className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Rewire</h1>
            <p className="mt-1 text-sm text-zinc-400">
              Agentic Memory Surgery Studio
            </p>
          </div>
          <Link href="/runs" className="ml-2 inline-flex h-8 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-200 transition hover:border-violet-500/40 hover:text-violet-200">Runs</Link>
          <Link href="/memory-graph" className="ml-2 inline-flex h-8 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-200 transition hover:border-violet-500/40 hover:text-violet-200">
            <Network size={13} className="text-violet-300" />
            Memory graph
          </Link>
          <Link href="/diff" className="ml-2 inline-flex h-8 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-200 transition hover:border-violet-500/40 hover:text-violet-200"><ArrowLeftRight size={13} className="text-violet-300" />Diff</Link>
          <Link href="/evaluation" className="ml-2 inline-flex h-8 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-200 transition hover:border-violet-500/40 hover:text-violet-200">Evaluation</Link>
        </div>

        <Separator className="my-8 bg-zinc-800" />

        <section>
          <h2 className="mb-4 text-xl font-semibold">
            Infrastructure Overview
          </h2>
          <Suspense fallback={<p>Checking services...</p>}>
            <InfrastructureStatus />
          </Suspense>
        </section>

        <section className="mt-10">
          <h2 className="mb-4 text-xl font-semibold">Workspace</h2>
          <Card className="border-zinc-800 bg-zinc-900">
            <CardHeader>
              <CardTitle className="text-white">Memory Surgery</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-zinc-400">
                Inspect, edit, pin and forget agent memories.
              </p>
              <p className="mt-4 text-sm text-violet-400">
                Workflow: Run → Memory Graph → Surgery → Diff → Evaluation
              </p>
            </CardContent>
          </Card>
        </section>
      </header>
    </main>
  );
}
