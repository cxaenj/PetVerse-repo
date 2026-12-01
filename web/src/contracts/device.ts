import { z } from "zod";
import { normalizeUid } from "@/lib/uid";

/** Frozen ESP32 <-> server contract. Mirrors docs/api.md. Do not change without updating firmware. */

export const IntakeStateSchema = z.enum([
  "BOOT_CHECK", "READY", "LOOKUP", "PET_SHOWN", "WEIGHING", "STABLE", "SAVING", "SAVED", "FAILED",
]);
export type IntakeState = z.infer<typeof IntakeStateSchema>;

const DeviceId = z.string().min(1).max(32);

export const HeartbeatSchema = z.object({
  device_id: DeviceId,
  fw_version: z.string().max(32),
  ip: z.string().max(45),
  rssi: z.number().int(),
  parts: z.object({ rfid: z.boolean(), hx711: z.boolean(), tft: z.boolean() }),
  state: IntakeStateSchema,
});
export type Heartbeat = z.infer<typeof HeartbeatSchema>;

export const LiveSchema = z.object({
  device_id: DeviceId,
  weight_kg: z.number().finite(),
  stable: z.boolean(),
  stable_count: z.number().int().min(0).max(8),
  state: IntakeStateSchema,
  pet_id: z.number().int().nullable(),
});
export type Live = z.infer<typeof LiveSchema>;

export const ScanSchema = z.object({
  device_id: DeviceId,
  uid: z.string().transform((v, ctx) => {
    const n = normalizeUid(v);
    if (!n) { ctx.addIssue({ code: "custom", message: "uid must be 8-20 hex chars" }); return z.NEVER; }
    return n;
  }),
});
export type Scan = z.infer<typeof ScanSchema>;

export const SpeciesSchema = z.enum(["cat", "dog"]);
export type Species = z.infer<typeof SpeciesSchema>;

export type ScanFound = {
  pet_id: number; name: string; species: Species; visit_id: number; last_weight_kg: number | null;
};
export type ScanUnknown = { unknown: true; uid: string };

export const TareModeSchema = z.enum(["empty", "carrier"]);
export type TareMode = z.infer<typeof TareModeSchema>;

export const MeasurementSchema = z.object({
  measurement_id: z.string().regex(/^[A-Za-z0-9-]{3,64}$/),
  pet_id: z.number().int().positive(),
  visit_id: z.number().int().positive(),
  device_id: DeviceId,
  weight_kg: z.number().gt(0).lte(60).transform((v) => Math.round(v * 1000) / 1000),
  tare_mode: TareModeSchema.default("empty"),
});
export type Measurement = z.infer<typeof MeasurementSchema>;

/** `held` (additive): true when the reading was kept but held for a staff check. Firmware may ignore it. */
export type MeasurementAck = { saved: true; measurement_id: string; duplicate: boolean; held?: boolean };
export type ApiError = { error: string };
