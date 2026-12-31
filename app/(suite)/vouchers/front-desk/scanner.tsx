"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readCode } from "@/modules/vouchers/rules";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> };
type Reader = (video: HTMLVideoElement) => Promise<string | null>;

/** The browser's own reader where there is one. iPhones and Firefox have none, so they load jsQR. */
async function createReader(): Promise<Reader> {
  const BarcodeDetector = (window as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (BarcodeDetector && (await BarcodeDetector.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    // Half a megapixel is plenty for a code, and keeps old phones quick.
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(data, width, height)?.data ?? null;
  };
}

const PAUSE = 150;

/** Reads the QR code of a printed voucher. Nothing is recorded, and the camera stops when it closes. */
export function Scanner({ onFound, onClose }: { onFound: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<"camera" | "code" | null>(null);
  const found = useRef(onFound);
  useEffect(() => { found.current = onFound; });

  useEffect(() => {
    let isOpen = true;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const read = await createReader();
        const element = video.current;
        if (!isOpen || !element) return stream.getTracks().forEach((track) => track.stop());
        element.srcObject = stream;
        await element.play();
        const look = async () => {
          if (!isOpen) return;
          const code = element.videoWidth > 0 ? await read(element).catch(() => null) : null;
          if (!isOpen) return;
          if (code && readCode(code)) return found.current(code);
          if (code) setProblem("code");
          timer = setTimeout(() => void look(), PAUSE);
        };
        void look();
      } catch {
        if (isOpen) setProblem("camera");
      }
    };
    void start();
    return () => {
      isOpen = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Scan a voucher</DialogTitle>
          <DialogDescription>Hold the QR code of the voucher in front of the camera.</DialogDescription>
        </DialogHeader>
        {problem === "camera" ? (
          <p role="alert" className="rounded-lg bg-warning p-3 text-warning-foreground">The camera could not be opened. Allow it in your browser, or type the voucher number.</p>
        ) : (
          <video ref={video} muted playsInline aria-label="Camera picture" className="aspect-square w-full rounded-lg bg-navy object-cover" />
        )}
        {problem === "code" && <p role="alert" className="text-destructive">This is not a guest voucher code.</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>{problem === "camera" ? "Type the number" : "Close"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
