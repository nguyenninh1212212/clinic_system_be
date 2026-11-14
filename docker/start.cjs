// The legacy application uses CLOUDINARY_URL for its public CDN base, while the
// Cloudinary SDK reserves that variable for a cloudinary:// credentials URI.
// Normalize inherited production env before any application/SDK imports run.
const legacyUrl = process.env.CLOUDINARY_URL;
if (legacyUrl && /^https?:\/\//i.test(legacyUrl)) {
  process.env.CLOUDINARY_ASSET_BASE_URL ||= legacyUrl;
  delete process.env.CLOUDINARY_URL;
}
process.env.CLOUDINARY_ASSET_BASE_URL ||= 'https://res.cloudinary.com';
require('../dist/main.js');
