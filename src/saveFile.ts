import type { ExportFormat } from "../shared/types";

/** Hands a file to the browser's downloads. Browsers replace characters a file name can't have. */
export function saveFile(data: Blob, title: string, format: ExportFormat): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = `${title}.${format}`;
  link.click();
  // Freed later, because some browsers read the address only after this function returns.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
