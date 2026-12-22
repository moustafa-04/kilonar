import * as DocumentPicker from 'expo-document-picker';

/**
 * Opens the system file picker; resolves to the chosen file or null.
 * Deliberately doesn't navigate: Android may rebuild the app's screens while
 * the picker is open, so navigating after it returns can hit a router that
 * isn't ready yet. Callers keep the result in local state instead.
 */
export async function pickHevyFile(): Promise<{ uri: string; name: string } | null> {
  // '*/*': phones label CSV files inconsistently (text/csv, text/comma-separated-values, octet-stream…);
  // the parser rejects anything that isn't a Hevy export.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, name: asset.name } : null;
}
