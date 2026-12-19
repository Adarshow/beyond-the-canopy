export interface AudioSummary {
  peaks: number[];
  duration: number;
  sampleRate?: number;
  bitDepth?: number;
  format?: string;
}

/** Reads the fmt chunk of a RIFF/WAVE file; decodeAudioData resamples, so this is the only reliable source of the native rate. */
function wavFormat(buffer: ArrayBuffer): Pick<AudioSummary, "sampleRate" | "bitDepth" | "format"> {
  const view = new DataView(buffer);
  const tag = (offset: number) => String.fromCharCode(...new Uint8Array(buffer, offset, 4));
  if (buffer.byteLength < 36 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return {};
  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const size = view.getUint32(offset + 4, true);
    if (tag(offset) === "fmt " && offset + 24 <= buffer.byteLength) {
      const code = view.getUint16(offset + 8, true);
      return {
        sampleRate: view.getUint32(offset + 12, true),
        bitDepth: view.getUint16(offset + 22, true),
        format: code === 3 ? "float" : "PCM",
      };
    }
    offset += 8 + size + (size % 2);
  }
  return {};
}

export async function summarizeAudio(buffer: ArrayBuffer, bars = 120): Promise<AudioSummary> {
  const header = wavFormat(buffer);
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(buffer.slice(0));
    const channel = audio.getChannelData(0);
    const size = Math.max(1, Math.floor(channel.length / bars));
    const peaks: number[] = [];
    for (let bar = 0; bar < bars; bar += 1) {
      let peak = 0;
      const end = Math.min(channel.length, (bar + 1) * size);
      for (let i = bar * size; i < end; i += 1) peak = Math.max(peak, Math.abs(channel[i]));
      peaks.push(peak);
    }
    const loudest = Math.max(...peaks, 1e-6);
    return { peaks: peaks.map((peak) => peak / loudest), duration: audio.duration, ...header };
  } finally {
    void context.close();
  }
}
