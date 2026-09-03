/**
 * Extracts the path from a URL, removing any query parameters or fragments
 * @param urlString The full URL to process
 * @returns The path part of the URL
 */
export function extractPathFromUrl(urlString: string): string {
  try {
    const url = new URL(urlString);
    return url.pathname;
  } catch (error) {
    console.error('Invalid URL:', urlString, error);
    return urlString;
  }
}
