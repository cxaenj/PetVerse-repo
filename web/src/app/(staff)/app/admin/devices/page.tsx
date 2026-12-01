import { listDevices } from "@/server/queries";
import { DevicesClient, type AdminDevice } from "./DevicesClient";

export const dynamic = "force-dynamic";

export default async function AdminDevicesPage() {
  const devices: AdminDevice[] = (await listDevices()).map((d) => ({
    id: d.id,
    name: d.name,
    last_seen: d.last_seen,
    ip: d.ip,
    rssi: d.rssi,
    fw_version: d.fw_version,
    state: d.state,
    calibrated_at: d.calibrated_at,
    parts: d.parts,
  }));
  return <DevicesClient devices={devices} />;
}
