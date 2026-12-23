import { notFound } from "next/navigation";
import ChatApp from "@/components/ChatApp";
import { SERVICE_MAP, SERVICES } from "@/lib/services";

export function generateStaticParams() {
  return SERVICES.map((service) => ({ service: service.id }));
}

export default async function ToolPage({ params }: { params: Promise<{ service: string }> }) {
  const { service } = await params;
  if (!SERVICE_MAP[service]) notFound();
  return <ChatApp initialService={service} />;
}
