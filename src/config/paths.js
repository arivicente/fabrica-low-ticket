import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PROJECT_ROOT = path.join(__dirname, '..', '..');

// Carrega o .env da raiz do motor (idempotente: não sobrescreve o que já existe)
dotenv.config({ path: path.join(PROJECT_ROOT, '.env'), quiet: true });

const resolveFromRoot = (target) =>
  path.isAbsolute(target) ? target : path.resolve(PROJECT_ROOT, target);

/**
 * Cofre de dados do negócio (histórico de ofertas + logs de alerta).
 * Fica FORA do repositório do motor: dados não são código.
 * Sobrescreva com VAULT_DIR no .env (relativo à raiz do motor ou absoluto).
 */
export const DATA_DIR = resolveFromRoot(process.env.VAULT_DIR || '../minerador-data');
export const VAULT_FILE = path.join(DATA_DIR, 'offers_vault.json');
export const ALERTS_DIR = path.join(DATA_DIR, 'alerts_log');

export function ensureDataDir() {
  for (const dir of [DATA_DIR, ALERTS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  return DATA_DIR;
}
