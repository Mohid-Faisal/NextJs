"use client";

import React from "react";
import { useParams } from "next/navigation";
import Shipment360View from "@/components/shipments/Shipment360View";

export default function ShipmentViewPage() {
  const params = useParams();
  const rawId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const shipmentId = parseInt(String(rawId || ""), 10);

  if (isNaN(shipmentId) || shipmentId <= 0) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Invalid shipment ID.
      </div>
    );
  }

  return <Shipment360View shipmentId={shipmentId} />;
}
