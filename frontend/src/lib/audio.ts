export interface AudioSummary {
  peaks: number[];
  duration: number;
  sampleRate?: number;
  bitDepth?: number;
  format?: string;
}

const MPEG_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

function id3v2Length(bytes: Uint8Array): number {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
  return 10 + size + (bytes[5] & 0x10 ? 10 : 0);
}

/** Reads the first MPEG frame header so MP3 uploads can show their native sample rate. */
function mp3Format(buffer: ArrayBuffer): Pick<AudioSummary, "sampleRate" | "format"> {
  const bytes = new Uint8Array(buffer);
  let offset = id3v2Length(bytes);
  const limit = Math.min(bytes.length - 4, offset + 64 * 1024);
  while (offset <= limit) {
    if (bytes[offset] === 0xff && (bytes[offset + 1] & 0xe0) === 0xe0) {
      const version = (bytes[offset + 1] >> 3) & 0x03;
      const layer = (bytes[offset + 1] >> 1) & 0x03;
      const rateIndex = (bytes[offset + 2] >> 2) & 0x03;
      const rates = MPEG_RATES[version];
      if (layer !== 0 && rateIndex !== 3 && rates) {
        return { sampleRate: rates[rateIndex], format: "MP3" };
      }
    }
    offset += 1;
  }
  return {};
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
  const format = header.sampleRate ? header : mp3Format(buffer);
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
    return { peaks: peaks.map((peak) => peak / loudest), duration: audio.duration, ...format };
  } finally {
    void context.close();
  }
}
