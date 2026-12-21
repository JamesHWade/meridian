"""Leave QuickTime's single mov_text track selectable but initially off."""

import struct
import sys
from pathlib import Path


def children(data, box, wanted):
    pos, end = box
    while pos + 8 <= end:
        size, kind = struct.unpack_from(">I4s", data, pos)
        if size < 8 or pos + size > end:
            raise ValueError("Unexpected MP4 box")
        if kind == wanted:
            yield pos + 8, pos + size
        pos += size


def caption_flag(data):
    movie = next(children(data, (0, len(data)), b"moov"))
    offsets = []
    for track in children(data, movie, b"trak"):
        media = next(children(data, track, b"mdia"))
        handler, _ = next(children(data, media, b"hdlr"))
        if data[handler + 8 : handler + 12] == b"sbtl":
            header, _ = next(children(data, track, b"tkhd"))
            offsets.append(header + 3)
    (offset,) = offsets
    return offset


if __name__ == "__main__":
    # Only touch the track_enabled bit in the newly muxed trailer.
    path = Path(sys.argv[1])
    data = path.read_bytes()
    offset = caption_flag(data)
    with path.open("r+b") as movie:
        movie.seek(offset)
        movie.write(bytes([data[offset] & 0xFE]))
