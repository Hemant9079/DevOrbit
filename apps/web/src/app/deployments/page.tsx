import { Suspense } from "react";
import { Delivery } from "@/components/delivery";

export const metadata = { title: "Deployments" };
export default function Deployments() {
  return <Suspense fallback={<p role="status">Loading…</p>}><Delivery page="Deployments"/></Suspense>;
}
