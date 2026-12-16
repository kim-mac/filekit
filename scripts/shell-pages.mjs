const directories = [
  'audio', 'images', 'pdf', 'video', 'social', 'data', 'about/licenses',
  'tools/social-media-image-resizer', 'tools/instagram-grid-maker', 'tools/instagram-carousel-splitter',
  'tools/youtube-thumbnail-resizer', 'tools/post-screenshot-card',
];

const shellFile = new RegExp('^(?:(?:' + directories.join('|') + ')/)?(?:index\\.(?:html|txt)|(?:__[^/]+/)*__[^/]+\\.txt)$');

export function isShellPage(file) {
  return shellFile.test(file.replaceAll('\\', '/'));
}
