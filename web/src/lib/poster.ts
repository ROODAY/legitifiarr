/** TMDB serves every size from the same path; the *arrs hand out "original" (often MBs), so ask for a grid-sized one. */
export function posterThumb(url: string): string {
  return url.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)original\//, '$1w342/');
}
