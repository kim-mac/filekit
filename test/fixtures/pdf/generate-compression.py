"""Regenerate FileKit's original CC0 compression sample with pypdf and Pillow."""

from io import BytesIO
from pathlib import Path
from random import Random

from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import ArrayObject, DecodedStreamObject, DictionaryObject, FloatObject, NameObject, NumberObject


def stream(writer, contents, entries):
    obj = DecodedStreamObject()
    obj.set_data(contents)
    obj.update({NameObject(key): value for key, value in entries.items()})
    return writer._add_object(obj)


def numbers(*values):
    return ArrayObject([NumberObject(value) for value in values])


def resources(**images):
    return DictionaryObject({
        NameObject("/XObject"): DictionaryObject({NameObject(f"/{name}"): ref for name, ref in images.items()}),
    })


writer = PdfWriter()
writer.pdf_header = "%PDF-1.6"
first, second = (writer.add_blank_page(350, 480) for _ in range(2))
width, height = 1200, 800
random = Random(15)
image = Image.new("RGB", (width, height))
image.putdata([
    ((x // 6 + noise) % 256, (y // 4 + noise) % 256, ((x + y) // 9 + noise) % 256)
    for y in range(height) for x in range(width) for noise in [random.randrange(41)]
])
jpeg = BytesIO()
image.save(jpeg, "JPEG", quality=100, subsampling=0)
image_entries = {
    "/Type": NameObject("/XObject"), "/Subtype": NameObject("/Image"),
    "/Width": NumberObject(width), "/Height": NumberObject(height),
    "/BitsPerComponent": NumberObject(8), "/ColorSpace": NameObject("/DeviceRGB"),
    "/Filter": NameObject("/DCTDecode"),
}
picture = stream(writer, jpeg.getvalue(), image_entries)
duplicate = stream(writer, jpeg.getvalue(), image_entries)
form = stream(writer, b"q 144 0 0 96 0 0 cm /Photo Do Q", {
    "/Type": NameObject("/XObject"), "/Subtype": NameObject("/Form"),
    "/BBox": numbers(0, 0, 144, 96), "/Matrix": numbers(0, 1, -1, 0, 96, 0),
    "/Resources": resources(Photo=picture),
})
first[NameObject("/Resources")] = resources(Photo=picture, Duplicate=duplicate)
first[NameObject("/Contents")] = stream(writer, b"q 144 0 0 96 30 210 cm /Photo Do Q\nq 216 0 0 144 30 30 cm /Duplicate Do Q", {})
first[NameObject("/Thumb")] = duplicate
second[NameObject("/Resources")] = resources(PhotoForm=form)
second[NameObject("/Contents")] = stream(writer, b"% Draw a form with a rotated matrix\nq 1 0 0 1 30 30 cm /PhotoForm Do Q", {})
second[NameObject("/UserUnit")] = FloatObject(1.5)
writer.add_metadata({"/Title": "Image compression sample"})
with Path(__file__).with_name("image-heavy.pdf").open("wb") as file:
    writer.write(file)
