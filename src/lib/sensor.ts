export type SensorAccess = "granted" | "denied" | "insecure" | "unsupported";

// iOS 13+ และ Chrome รุ่นใหม่ต้องขออนุญาตผ่านฟังก์ชันนี้ก่อน เบราว์เซอร์ที่ไม่มีใช้เซนเซอร์ได้เลย
interface PermissionedOrientationEvent {
  requestPermission?: () => Promise<"granted" | "denied">;
}

/** ต้องเรียกจากการแตะปุ่มโดยตรง ไม่อย่างนั้น iOS จะปฏิเสธทันที */
export async function requestSensorAccess(): Promise<SensorAccess> {
  if (!window.isSecureContext) return "insecure";
  if (!("DeviceOrientationEvent" in window)) return "unsupported";

  const { requestPermission } = DeviceOrientationEvent as unknown as PermissionedOrientationEvent;
  if (!requestPermission) return "granted";
  try {
    return await requestPermission.call(DeviceOrientationEvent);
  } catch {
    return "denied";
  }
}
