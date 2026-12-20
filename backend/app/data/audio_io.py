"""Shared audio decoding for imports and inference."""

from contextlib import contextmanager
from pathlib import Path
from tempfile import SpooledTemporaryFile

import soundfile

MP3_SUFFIXES = {".mp3", ".mpga", ".mp2", ".mpeg"}
_MPEG_RATES = {
    0b11: (44100, 48000, 32000),
    0b10: (22050, 24000, 16000),
    0b00: (11025, 12000, 8000),
}


def copy_ogg_without_skeleton(source, destination) -> bool:
    """Remove Ogg Skeleton metadata pages while preserving every audio page."""
    skeletons = set()
    while header := source.read(27):
        if len(header) != 27 or header[:5] != b"OggS\x00":
            raise ValueError("Invalid or truncated Ogg page header.")
        segments = source.read(header[26])
        if len(segments) != header[26]:
            raise ValueError("Truncated Ogg segment table.")
        payload_size = sum(segments)
        payload = source.read(payload_size)
        if len(payload) != payload_size:
            raise ValueError("Truncated Ogg page data.")
        serial = header[14:18]
        if header[5] & 0x02 and payload.startswith(b"fishead\x00"):
            skeletons.add(serial)
        if serial not in skeletons:
            destination.write(header)
            destination.write(segments)
            destination.write(payload)
    return bool(skeletons)


def mpeg_frame_length(header: bytes) -> int | None:
    if len(header) < 4 or header[0] != 0xFF or header[1] & 0xE0 != 0xE0:
        return None
    version = (header[1] >> 3) & 0x03
    layer = (header[1] >> 1) & 0x03
    bitrate_index = (header[2] >> 4) & 0x0F
    rate_index = (header[2] >> 2) & 0x03
    padding = (header[2] >> 1) & 0x01
    if version == 0b01 or layer == 0 or bitrate_index in {0, 15} or rate_index == 3:
        return None
    rates = _MPEG_RATES.get(version)
    if rates is None:
        return None
    sample_rate = rates[rate_index]
    mpeg1 = version == 0b11
    if layer == 0b11:  # Layer I
        bitrates = (0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448)
        return (12 * bitrates[bitrate_index] * 1000 // sample_rate + padding) * 4
    if layer == 0b10:  # Layer II
        bitrates = (
            (0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384)
            if mpeg1
            else (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)
        )
        return 144 * bitrates[bitrate_index] * 1000 // sample_rate + padding
    bitrates = (
        (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320)
        if mpeg1
        else (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)
    )
    slot = 144 if mpeg1 else 72
    return slot * bitrates[bitrate_index] * 1000 // sample_rate + padding


def mp3_payload_offset(data: bytes, scan: int = 64 * 1024) -> int | None:
    """Return the first ID3 tag or MPEG frame, skipping leading junk."""
    window = data[:scan]
    if window.startswith(b"ID3"):
        return 0
    tagged = window.find(b"ID3")
    if tagged >= 0:
        return tagged
    limit = max(0, len(window) - 4)
    for index in range(limit):
        length = mpeg_frame_length(window[index : index + 4])
        if length and index + length + 4 <= len(window):
            if mpeg_frame_length(window[index + length : index + length + 4]):
                return index
        elif length and index + 4 <= len(window):
            return index
    return None


def sniff_audio_suffix(header: bytes, content_type: str | None = None) -> str | None:
    if header.startswith(b"RIFF") and header[8:12] == b"WAVE":
        return ".wav"
    if header.startswith(b"fLaC"):
        return ".flac"
    if header.startswith(b"OggS"):
        return ".ogg"
    if header.startswith(b"FORM") and header[8:12] in {b"AIFF", b"AIFC"}:
        return ".aiff"
    if header.startswith(b"ID3") or mp3_payload_offset(header) is not None:
        return ".mp3"
    mime = (content_type or "").split(";")[0].strip().lower()
    return {
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/wave": ".wav",
        "audio/flac": ".flac",
        "audio/ogg": ".ogg",
        "audio/mpeg": ".mp3",
        "audio/mp3": ".mp3",
        "audio/x-mpeg": ".mp3",
        "audio/mpeg3": ".mp3",
        "audio/aiff": ".aiff",
        "audio/x-aiff": ".aiff",
    }.get(mime)


def _open_soundfile(source):
    return soundfile.SoundFile(source)


@contextmanager
def open_audio(path: Path):
    try:
        clip = _open_soundfile(path)
    except soundfile.LibsndfileError:
        suffix = path.suffix.lower()
        if suffix == ".ogg":
            # libsndfile rejects some valid Ogg files when a Skeleton metadata
            # stream precedes the Vorbis stream. Retry without that stream.
            with path.open("rb") as source, SpooledTemporaryFile(max_size=8 * 1024 * 1024) as audio:
                if not copy_ogg_without_skeleton(source, audio):
                    raise
                audio.seek(0)
                with soundfile.SoundFile(audio) as decoded:
                    yield decoded
            return
        if suffix in MP3_SUFFIXES or suffix == "":
            payload = path.read_bytes()
            start = mp3_payload_offset(payload)
            if start:
                with SpooledTemporaryFile(max_size=8 * 1024 * 1024) as audio:
                    audio.write(payload[start:])
                    audio.seek(0)
                    with soundfile.SoundFile(audio) as decoded:
                        yield decoded
                return
        raise
    with clip:
        yield clip
