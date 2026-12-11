const checked = '2026-12-06';

type Fact = { label: string; filekit: string; other: string; source: string };
type Comparison = { name: string; task: string; tool: string; difference: string; description: string; checked: string; facts: Fact[] };
const fact = (label: string, filekit: string, other: string, source: string): Fact => ({ label, filekit, other, source });
const processing = (other: string, source: string) => fact('File processing', 'Runs on your device in the browser.', other, source);
const account = (other: string, source: string) => fact('Account', 'No account.', other, source);
const limits = (filekit: string, other: string, source: string) => fact('Limits', filekit, other, source);
const license = (other: string, source: string) => fact('Source and license', 'MIT-licensed app source.', other, source);
const price = (other: string, source: string) => fact('Price', 'Free.', other, source);

export const comparisons: Record<string, Comparison> = {
  'remove-bg': {
    name: 'remove.bg', task: 'image background removal', tool: 'remove-background', difference: 'Local Removal',
    description: 'Compare FileKit and remove.bg for background removal. FileKit runs in your browser for free, with no account or image uploads.',
    checked, facts: [
      processing('The web tool accepts image uploads.', 'https://www.remove.bg/upload'),
      account('The site lists a free account with one bonus credit. The public upload page offers an image picker.', 'https://www.remove.bg/cs/help/a/what-is-the-difference-between-the-free-plan-subscription-and-pay-as-you-go'),
      limits('Device-dependent. Original-stage output on iOS has a 1,280 px long-edge cap.',
        'Up to 22 MB per image. Preview output is capped at 0.25 MP and high-resolution output at 50 MP.',
        'https://www.remove.bg/help/a/what-is-the-maximum-image-resolution-file-size'),
      license('The hosted tool is provided under its service terms.', 'https://www.remove.bg/tos'),
      price('Free low-resolution output for personal use. Paid credits cover higher resolutions and commercial use.',
        'https://www.remove.bg/help/a/is-remove-bg-free-%3F.class'),
    ],
  },
  ilovepdf: {
    name: 'iLovePDF', task: 'PDF compression', tool: 'compress-pdf', difference: 'Local Compression',
    description: 'Compare FileKit and iLovePDF for PDF compression. FileKit shrinks PDFs for free on your device, with no account or file uploads.',
    checked, facts: [
      processing('The web service processes files on its servers.', 'https://www.ilovepdf.com/help/security'),
      account('The public compressor offers a file picker. The service terms describe registered and unregistered users.', 'https://www.ilovepdf.com/help/terms'),
      limits('Depends on device memory. Oversized source images may retain their original encoding.',
        'The pricing table lists 200 MB for Basic Compress PDF and 4 GB for Premium.', 'https://www.ilovepdf.com/pricing'),
      license('iLovePDF retains or licenses the rights to its service and programs.', 'https://www.ilovepdf.com/help/terms'),
      price('A free Basic tier and paid Premium and Business tiers.', 'https://www.ilovepdf.com/pricing'),
    ],
  },
  smallpdf: {
    name: 'Smallpdf', task: 'PDF compression', tool: 'compress-pdf', difference: 'Local Compression',
    description: 'Compare FileKit and Smallpdf. Compress PDFs for free in your browser with FileKit, with no daily quota, signup, or file uploads.',
    checked, facts: [
      processing('The web compressor accepts uploads and describes server-side file deletion.', 'https://smallpdf.com/compress-pdf'),
      account('The public compressor offers a free upload flow.', 'https://smallpdf.com/compress-pdf'),
      limits('Depends on device memory. Oversized source images may retain their original encoding.',
        'The free tier applies daily download limits to Basic Compression.', 'https://smallpdf.com/pricing'),
      license('The web compressor is offered as a hosted service under Smallpdf’s terms.', 'https://smallpdf.com/terms'),
      price('Basic compression has a free tier. Moderate and Strong compression are paid features.', 'https://smallpdf.com/compress-pdf'),
    ],
  },
  cloudconvert: {
    name: 'CloudConvert', task: 'format conversion', tool: 'mp4-to-mp3', difference: 'Local Conversion',
    description: 'Compare FileKit and CloudConvert for file conversion. FileKit converts media on your device for free, with no signup or file uploads.',
    checked, facts: [
      processing('The service processes uploaded files on its infrastructure.', 'https://cloudconvert.com/security'),
      account('The published free plan offers sign-up.', 'https://cloudconvert.com/pricing'),
      limits('Depends on browser codec support, available memory, and the format.',
        'The free plan lists 1 GB per file and 10 conversion credits per day.', 'https://cloudconvert.com/pricing'),
      license('The conversion service is offered under its terms, which restrict reverse engineering of its implementation.', 'https://cloudconvert.com/terms'),
      price('Free tier, paid credit packages, subscriptions, and enterprise plans.', 'https://cloudconvert.com/pricing'),
    ],
  },
};
