import QRCode from "qrcode";

/** Generates a QR code PNG buffer that encodes the given URL. */
export async function generateQrPngBuffer(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: "png",
    errorCorrectionLevel: "H",
    margin: 2,
    width: 640,
    color: {
      dark: "#2A0C16",
      light: "#FFFFFF",
    },
  });
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: "H",
    margin: 2,
    width: 480,
    color: {
      dark: "#2A0C16",
      light: "#FFFFFF",
    },
  });
}
