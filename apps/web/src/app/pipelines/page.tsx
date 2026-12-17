import { Suspense } from "react";
import { Delivery } from "@/components/delivery";

export const metadata = { title: "Pipelines" };
export default function Pipelines() {
  return <Suspense fallback={<p role="status">Loading…</p>}><Delivery page="Pipelines"/></Suspense>;
}
