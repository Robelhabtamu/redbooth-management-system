-- Mobile devices commonly produce HEIC/HEIF images. Keep proof buckets private,
-- retain the existing 10 MB limit, and align accepted MIME types with the picker.
update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf'
]
where id in ('transaction-proofs', 'paper-proofs');
