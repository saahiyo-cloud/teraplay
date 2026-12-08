export function matchResolvedFile(video, files) {
  const candidates = files.filter(file => file && !file.is_directory);
  const exact = candidates.find(file => file.fs_id != null && String(file.fs_id) === String(video.id));
  if (exact) return exact;
  // Older imports used timestamp_index when TeraBox omitted fs_id.
  if (video.id != null && !/^\d{13}_\d+$/.test(String(video.id))) return null;
  const named = candidates.filter(file => file.filename === video.title);
  return named.length === 1 ? named[0] : null;
}
