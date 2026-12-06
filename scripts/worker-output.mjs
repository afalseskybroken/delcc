// Raw child output is bounded in bytes. Result previews have their own byte limit.
export const OUTPUT_CAP = 1024 * 1024;
export const TRUNCATION_MARK = "…[delcc-worker: output truncated]";

export function createOutputCapture(cap = OUTPUT_CAP) {
  if (!Number.isSafeInteger(cap) || cap < 0) throw new Error("invalid output cap");
  const chunks = [];
  let retainedBytes = 0, totalBytes = 0;
  return {
    append(chunk) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += bytes.length;
      const keep = Math.min(bytes.length, cap - retainedBytes);
      // Copy the retained prefix: a subarray alone could retain an oversized buffer.
      if (keep > 0) { chunks.push(Buffer.from(bytes.subarray(0, keep))); retainedBytes += keep; }
    },
    result() {
      const truncated = totalBytes > retainedBytes;
      const bytes = Buffer.concat(chunks, retainedBytes);
      // A cap ending inside UTF-8 must not invent a replacement character in a preview.
      const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes, { stream: truncated });
      return { text, retainedBytes, totalBytes, truncated };
    },
  };
}

export function outputPreview(value, limit, captureTruncated = false) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error("invalid preview cap");
  const bytes = Buffer.from(String(value ?? ""));
  const truncated = captureTruncated || bytes.length > limit;
  const prefix = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes.subarray(0, limit), { stream: truncated });
  return prefix + (truncated ? "\n" + TRUNCATION_MARK : "");
}
