export const customerTimeZone = "Asia/Kolkata";

// Inputs are instants. Callers must never pass naive date strings or apply offsets manually.
export function formatCustomerTime(instant: Date, timeZone = customerTimeZone) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).format(instant);
}
