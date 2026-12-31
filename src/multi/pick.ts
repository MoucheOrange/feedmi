// Choix du serveur : Supabase si le fichier .env donne l'adresse et la clé du projet,
// sinon la simulation (amis fictifs). On peut aussi forcer la simulation pour une démonstration.
import { Backend } from './backend';
import { SimBackend } from './sim';
import { SupabaseBackend } from './supabase';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

let current: Backend | null = null;
let forceSim = false;

export const serverConfigured = () => !!(URL && KEY);

export function getBackend(): Backend {
  if (!current) current = serverConfigured() && !forceSim ? new SupabaseBackend(URL, KEY) : new SimBackend();
  return current;
}

/** Passer en démonstration (ou revenir au vrai serveur). Le store doit être vidé ensuite. */
export function setDemo(on: boolean) {
  forceSim = on;
  current = null;
}

export const isDemo = () => getBackend().kind === 'sim';
