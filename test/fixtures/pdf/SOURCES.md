# PDF fixtures

FileKit generated these original fixtures with [generate.py](generate.py) using pypdf and Pillow. The PDF fixtures are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- `mixed.pdf` has selectable text, mixed dimensions, rotation, external and internal links, and a bookmark.
- `scan.pdf` has a synthetic scanned page.
- `form.pdf` has a text field.
- `encrypted.pdf` uses AES-256 and the test password `filekit-test`.
- `large.pdf` has 321 text pages.
- `image-heavy.pdf` uses a synthetic high-resolution JPEG, an exact duplicate image, a thumbnail, and a rotated Form XObject on a page with a non-default unit size. Regenerate it with [generate-compression.py](generate-compression.py) using pypdf and Pillow.

The original form designs and contents below are also CC0. Regenerate them with [generate-forms.mjs](generate-forms.mjs) or [generate-word-form.ps1](generate-word-form.ps1).

- `flat-vector.pdf` uses outlined labels, vector fields, and a low-confidence second page. There are no extractable characters.
- `flat-scan.pdf` simulates a scan using a blurred, JPEG-compressed image of the form. Both flat fixtures use outlines from the bundled [Lato font](../../../licenses/pdf-fonts/lato-OFL.txt) under SIL OFL 1.1.
- `flat-word.pdf` was exported from Microsoft Word. It contains the original fixture text, Word shapes, and Word's embedded Arial subsets under [Microsoft's document embedding terms](https://learn.microsoft.com/en-us/typography/fonts/font-faq#document-embedding).
- `form-mixed.pdf` includes empty and filled text fields, a multiline field, a checkbox, a radio group, a dropdown, a list box, a signature widget, and a rotated page with a field.
- `form-widget-only.pdf` includes a widget whose parent holds the field name, type and existing value. The PDF lacks an AcroForm dictionary.
- `form-xfa.pdf` carries a minimal XFA stream. `form-hybrid.pdf` combines that stream with the mixed AcroForm fixture.
