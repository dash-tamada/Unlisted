"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { QrCode, Camera, CheckCircle2, XCircle, AlertTriangle, CameraOff } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

type Result =
  | { kind: "success"; fullName: string; mobile: string }
  | { kind: "already_used"; message: string; fullName?: string }
  | { kind: "invalid"; message: string };

// Camera scanning uses the browser's native BarcodeDetector API where
// available (Chrome/Edge/Android) — no extra JS library needed. It's a
// progressive enhancement on top of manual code entry, which is the
// reliable path on every device/browser (including iOS Safari, which
// doesn't implement BarcodeDetector). Typed in types/barcode-detector.d.ts.

export default function StaffScanPage() {
  const params = useParams<{ campaignId: string }>();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [cameraSupported, setCameraSupported] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanningRef = useRef(false);

  useEffect(() => {
    setCameraSupported(typeof window !== "undefined" && "BarcodeDetector" in window);
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The <video> element only exists in the DOM once cameraActive is true
  // (see the JSX below), so the stream can only be attached — and the scan
  // loop only started — AFTER that state flip has actually been rendered.
  // Doing this in startCamera() itself was too early: videoRef.current was
  // still null at that point, so the stream silently never reached the
  // video element (black box) and the scan loop's own null-check made it
  // return immediately without ever scheduling a frame.
  useEffect(() => {
    if (!cameraActive || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch(() => {});
    scanningRef.current = true;
    scanLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive]);

  async function submitCode(raw: string) {
    const value = raw.trim();
    if (!value) return;
    setChecking(true);
    setResult(null);
    try {
      const res = await fetch(`/api/staff/campaigns/${params.campaignId}/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
      });
      const data = await res.json();
      if (res.ok) {
        setResult({ kind: "success", fullName: data.registration?.fullName, mobile: data.registration?.mobile });
      } else if (data.status === "ALREADY_USED") {
        setResult({ kind: "already_used", message: data.error, fullName: data.registration?.fullName });
      } else {
        setResult({ kind: "invalid", message: data.error || "That code isn't valid." });
      }
    } catch {
      setResult({ kind: "invalid", message: "Something went wrong. Please try again." });
    } finally {
      setChecking(false);
      setCode("");
    }
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitCode(code);
  }

  async function startCamera() {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      // Mounting the <video> element happens here (see JSX below) — the
      // effect above picks up streamRef.current once it's actually in the DOM.
      setCameraActive(true);
    } catch {
      setCameraError("Couldn't access the camera — check permissions, or enter the code manually below.");
    }
  }

  function stopCamera() {
    scanningRef.current = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }

  function scanLoop() {
    if (!scanningRef.current || !window.BarcodeDetector || !videoRef.current) return;
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });

    const tick = async () => {
      if (!scanningRef.current || !videoRef.current) return;
      try {
        const codes = await detector.detect(videoRef.current);
        if (codes.length > 0 && !checking) {
          stopCamera();
          submitCode(codes[0].rawValue);
          return;
        }
      } catch {
        // transient decode errors are expected between frames — ignore
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-ink-900">QR Scanner</h1>
        <p className="mt-1 text-sm text-ink-500">Scan a participant's QR code or enter their code manually. Each code works once.</p>
      </div>

      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        {cameraSupported ? (
          <div>
            {cameraActive ? (
              <div className="space-y-3">
                <video ref={videoRef} className="aspect-square w-full rounded-xl bg-ink-950 object-cover" muted playsInline autoPlay />
                <Button variant="secondary" size="sm" className="w-full" onClick={stopCamera}>
                  <CameraOff className="h-3.5 w-3.5" /> Stop Camera
                </Button>
              </div>
            ) : (
              <Button variant="secondary" className="w-full justify-center" onClick={startCamera}>
                <Camera className="h-4 w-4" /> Scan with Camera
              </Button>
            )}
            {cameraError && <p className="mt-2 text-xs text-danger">{cameraError}</p>}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-xs text-ink-500">
            <AlertTriangle className="h-3.5 w-3.5" /> Camera scanning isn't supported on this browser — enter the code manually below.
          </p>
        )}

        <form onSubmit={handleManualSubmit} className="mt-4 flex gap-2">
          <div className="relative flex-1">
            <QrCode className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/40" />
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Enter code, e.g. 8XK293R4"
              className="pl-10 font-mono uppercase tracking-wider"
            />
          </div>
          <Button type="submit" loading={checking}>
            Validate
          </Button>
        </form>
      </div>

      {result && (
        <div
          className={`rounded-xl2 border p-5 ${
            result.kind === "success"
              ? "border-success/30 bg-success/5"
              : result.kind === "already_used"
                ? "border-gold-400/30 bg-gold-400/5"
                : "border-danger/30 bg-danger/5"
          }`}
        >
          {result.kind === "success" && (
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
              <div>
                <p className="text-sm font-semibold text-ink-900">Checked in</p>
                <p className="mt-0.5 text-sm text-ink-600">
                  {result.fullName} {result.mobile ? `— ${result.mobile}` : ""}
                </p>
              </div>
            </div>
          )}
          {result.kind === "already_used" && (
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" />
              <div>
                <p className="text-sm font-semibold text-ink-900">Already used</p>
                <p className="mt-0.5 text-sm text-ink-600">
                  {result.fullName ? `${result.fullName} — ` : ""}
                  {result.message}
                </p>
              </div>
            </div>
          )}
          {result.kind === "invalid" && (
            <div className="flex items-start gap-3">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
              <div>
                <p className="text-sm font-semibold text-ink-900">Invalid code</p>
                <p className="mt-0.5 text-sm text-ink-600">{result.message}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
