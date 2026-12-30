"""Profile photos: whatever was uploaded becomes a small, plain JPG."""

import io

from PIL import Image, ImageOps

SIDE = 800
# A 0.5 GB server must be able to open it.
MAX_PIXELS = 30_000_000


class BadPhoto(Exception):
    """Not a picture we can use. The message is for the person."""


def tidy_photo(data: bytes) -> bytes:
    """Upright, at most 800 pixels a side, and without the hidden details a phone adds, such
    as where it was taken."""
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG")) as im:
            if im.width * im.height > MAX_PIXELS:
                raise BadPhoto("This photo is too large. Use one under 30 megapixels.")
            im.draft("RGB", (SIDE, SIDE))
            upright = ImageOps.exif_transpose(im)
            upright.thumbnail((SIDE, SIDE))
            rgba = upright.convert("RGBA")
    except BadPhoto:
        raise
    except Image.DecompressionBombError as exc:
        raise BadPhoto("This photo is too large. Use one under 30 megapixels.") from exc
    except Exception as exc:  # broken files fail in many ways inside the decoder
        raise BadPhoto("We couldn't open this photo. Use a JPG or PNG.") from exc
    # A new picture, so nothing from the original file comes along.
    clean = Image.new("RGB", rgba.size, "white")
    clean.paste(rgba, mask=rgba.getchannel("A"))
    out = io.BytesIO()
    clean.save(out, "JPEG", quality=85, optimize=True)
    return out.getvalue()
