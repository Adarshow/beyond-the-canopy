"""Shared audio decoding for imports and inference."""

from contextlib import contextmanager
from pathlib import Path
from tempfile import SpooledTemporaryFile

import soundfile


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


@contextmanager
def open_audio(path: Path):
    try:
        clip = soundfile.SoundFile(path)
    except soundfile.LibsndfileError:
        if path.suffix.lower() != ".ogg":
            raise
        # libsndfile rejects some valid Ogg files when a Skeleton metadata
        # stream precedes the Vorbis stream. Retry without that stream.
        with path.open("rb") as source, SpooledTemporaryFile(max_size=8 * 1024 * 1024) as audio:
            if not copy_ogg_without_skeleton(source, audio):
                raise
            audio.seek(0)
            with soundfile.SoundFile(audio) as decoded:
                yield decoded
        return
    with clip:
        yield clip
