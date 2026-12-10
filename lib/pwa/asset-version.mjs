export const versionedAsset = /^\/_filekit\/([a-f0-9]{20})(\/(?:workers|bg-runtime)\/.*)$/;

export function pageBuild() {
  return globalThis.document?.querySelector('meta[name="filekit-build"]')?.content;
}

export function versionedAssetPath(path, version = pageBuild() ?? versionedAsset.exec(globalThis.location?.pathname)?.[1]) {
  // Language packs already carry a content revision and are verified by the OCR loader.
  return version && /^\/(?:workers|bg-runtime)\//.test(path) && !path.endsWith('.traineddata')
    ? `/_filekit/${version}${path}` : path;
}
