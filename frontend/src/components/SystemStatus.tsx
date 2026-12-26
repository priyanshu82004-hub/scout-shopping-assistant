"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

interface Health {
  database: boolean;
  productProviderConfigured: boolean;
  aiProviderConfigured: boolean;
}

export function SystemStatus() {
  const [health, setHealth] = useState<Health | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/health`)
      .then((r) => r.json())
      .then((body: { data: Health }) => setHealth(body.data))
      .catch(() => setUnreachable(true));
  }, []);

  if (unreachable) return <p className="mt-8 text-red-700">The API is unreachable.</p>;
  if (!health) return <p className="mt-8 text-slate-500">Checking system status…</p>;

  const rows: [string, boolean, string][] = [
    ["Database", health.database, "Unavailable"],
    ["Product search", health.productProviderConfigured, "Integration unavailable: no API key"],
    ["AI assistant", health.aiProviderConfigured, "Integration unavailable: no API key"],
  ];

  return (
    <ul className="mt-8 divide-y rounded-lg border bg-white">
      {rows.map(([label, up, problem]) => (
        <li key={label} className="flex justify-between gap-4 px-4 py-3">
          <span className="font-medium">{label}</span>
          <span className={up ? "text-green-700" : "text-amber-700"}>
            {up ? (label === "Database" ? "Connected" : "Key configured") : problem}
          </span>
        </li>
      ))}
    </ul>
  );
}
