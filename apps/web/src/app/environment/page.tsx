import { Suspense } from "react";
import { Delivery } from "@/components/delivery";

export const metadata = { title: "Environment" };
export default function Environment() {
  return <Suspense fallback={<p role="status">Loading…</p>}><Delivery page="Environment"/></Suspense>;
}
