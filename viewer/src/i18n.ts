// UI strings for the viewer. The diagram content itself (labels, descriptions) is written
// by the agent in the language set in architecture.json ("lang"); this only covers the chrome.
export interface Strings {
  howItWorks: string; startTour: string; endTour: string; step: string
  stepOf: (n: number, total: number) => string
  back: string; next: string; done: string; keys: string
  connections: string; files: string; backToOverview: string; toggleTheme: string
  counts: (c: number, k: number, g: number) => string
  hint: string; saved: string; locale: string
  view: string; viewMap: string; viewIso: string
  zoomIn: string; zoomOut: string; fit: string; expand: string; collapse: string
  nodeHint: string; minimap: string
  kinds: Record<string, string>
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const pluriel = (n: number, one: string) => `${n} ${one}${n < 2 ? '' : 's'}` // French: 0 takes the singular

const en: Strings = {
  howItWorks: 'How it works', startTour: 'Start tour', endTour: 'End tour', step: 'Step',
  stepOf: (n, t) => `${n} of ${t}`,
  back: 'Back', next: 'Next', done: 'Done', keys: '← → to move · Esc to close',
  connections: 'Connections', files: 'Files', backToOverview: 'Back to overview', toggleTheme: 'Toggle light and dark mode',
  counts: (c, k, g) => `${plural(c, 'component')} · ${plural(k, 'connection')} · ${plural(g, 'group')}`,
  hint: 'Pick a component on the map to see its role.', saved: 'Saved', locale: 'en-GB',
  view: 'View', viewMap: 'Map', viewIso: '3D',
  zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Show the whole map', expand: 'Open the panel', collapse: 'Close the panel',
  nodeHint: 'Press Enter to see its role.', minimap: 'Minimap',
  kinds: {},
}

const fr: Strings = {
  howItWorks: 'Comment ça marche', startTour: 'Lancer la visite', endTour: 'Fermer la visite', step: 'Étape',
  stepOf: (n, t) => `${n} sur ${t}`,
  back: 'Retour', next: 'Suivant', done: 'Terminer', keys: '← → pour naviguer · Échap pour fermer',
  connections: 'Connexions', files: 'Fichiers', backToOverview: 'Retour à la vue d’ensemble', toggleTheme: 'Basculer entre mode clair et sombre',
  counts: (c, k, g) => `${pluriel(c, 'composant')} · ${pluriel(k, 'connexion')} · ${pluriel(g, 'groupe')}`,
  hint: 'Choisissez un composant sur la carte pour voir son rôle.', saved: 'Généré le', locale: 'fr-FR',
  view: 'Vue', viewMap: 'Carte', viewIso: '3D',
  zoomIn: 'Zoomer', zoomOut: 'Dézoomer', fit: 'Voir toute la carte', expand: 'Ouvrir le panneau', collapse: 'Fermer le panneau',
  nodeHint: 'Appuyez sur Entrée pour voir son rôle.', minimap: 'Mini-carte',
  kinds: { user: 'utilisateur', ui: 'interface', api: 'API', service: 'service', worker: 'tâche de fond', cli: 'CLI', database: 'base de données', storage: 'stockage', external: 'externe', config: 'configuration' },
}

const es: Strings = {
  howItWorks: 'Cómo funciona', startTour: 'Iniciar recorrido', endTour: 'Cerrar recorrido', step: 'Paso',
  stepOf: (n, t) => `${n} de ${t}`,
  back: 'Atrás', next: 'Siguiente', done: 'Terminar', keys: '← → para moverse · Esc para cerrar',
  connections: 'Conexiones', files: 'Archivos', backToOverview: 'Volver a la vista general', toggleTheme: 'Cambiar entre modo claro y oscuro',
  counts: (c, k, g) => `${plural(c, 'componente')} · ${plural(k, 'conexión', 'conexiones')} · ${plural(g, 'grupo')}`,
  hint: 'Elige un componente del mapa para ver su función.', saved: 'Generado el', locale: 'es-ES',
  view: 'Vista', viewMap: 'Mapa', viewIso: '3D',
  zoomIn: 'Acercar', zoomOut: 'Alejar', fit: 'Ver todo el mapa', expand: 'Abrir el panel', collapse: 'Cerrar el panel',
  nodeHint: 'Pulsa Intro para ver su función.', minimap: 'Minimapa',
  kinds: { user: 'usuario', ui: 'interfaz', api: 'API', service: 'servicio', worker: 'tarea en segundo plano', cli: 'CLI', database: 'base de datos', storage: 'almacenamiento', external: 'externo', config: 'configuración' },
}

const DICTS: Record<string, Strings> = { en, fr, es }

export let T: Strings = en
/** Pick the dictionary from a BCP-47 tag ("fr", "fr-FR", "es-MX"); unknown tags fall back to English. */
export function setLang(lang?: string) {
  const code = (lang ?? 'en').toLowerCase().split('-')[0]
  T = DICTS[code] ?? en
  document.documentElement.lang = DICTS[code] ? code : 'en'
}
export const kindLabel = (k: string) => T.kinds[k] ?? k
