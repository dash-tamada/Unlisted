// Required fallback for the @modal parallel-route slot — Next.js renders
// this for every route that doesn't have a matching page inside app/@modal
// (i.e. everywhere except when the intercepted campaign/[code]/event route
// is active), so admin, staff, and every other public page render nothing
// extra here.
export default function ModalSlotDefault() {
  return null;
}
