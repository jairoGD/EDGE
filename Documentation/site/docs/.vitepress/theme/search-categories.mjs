export const searchCategories = [
  { id: 'all', label: 'All' },
  { id: 'scripts', label: 'Scripts' },
  { id: 'nodes', label: 'Nodes' },
  { id: 'editor', label: 'Editor' },
  { id: 'engine', label: 'Engine' },
  { id: 'assets', label: 'Assets' },
  { id: 'guides', label: 'Guides' }
];

export function categoryForSearchResult(id) {
  const path = String(id).split('#', 1)[0];
  const segments = path.split('/').filter(Boolean);
  if (segments.includes('python') || segments.includes('scripting')) return 'scripts';
  if (segments.includes('nodes') || segments.includes('shader-nodes')) return 'nodes';
  if (segments.includes('editor')) return 'editor';
  if (segments.includes('engine')) return 'engine';
  if (segments.includes('assets')) return 'assets';
  return 'guides';
}

export function filterSearchResults(results, category, limit = 16) {
  const matching = category === 'all'
    ? results
    : results.filter((result) => categoryForSearchResult(result.id) === category);
  return matching.slice(0, limit);
}
